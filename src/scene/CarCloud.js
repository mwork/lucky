/**
 * 极氪 001 FR 车形点云。
 *
 * 数据来自官网 3D 看车模型包（LayaAir .lm 压缩网格），经解析、剔除展厅地面与内饰、
 * 按面积加权采样并提取特征棱线后，量化成 Int16 存入 zeekr-car-data.js。
 * 模型坐标：x=车宽 y=车高 z=车长（车头朝 -z），单位米。
 */

// 材质类别 → 粒子外观。类别定义见导出脚本
// 0 车漆 1 玻璃 2 灯组 3 轮胎 4 金属 5 黑塑/碳纤维 6 红色件 7 内饰 8 特征棱线
export const CAR_CLASS_LOOK = [
  { kind: 1, role: 1, gain: [0.50, 0.86], size: [0.036, 0.066], blend: 0.24, speed: 0 },
  { kind: 2, role: 2, gain: [0.72, 1.12], size: [0.038, 0.070], blend: 0.20, speed: 0 },
  { kind: 10, role: 4, gain: [1.00, 1.40], size: [0.080, 0.150], blend: 0.10, speed: [0.3, 0.9] },
  { kind: 3, role: 3, gain: [0.32, 0.58], size: [0.034, 0.062], blend: 0.18, speed: 0 },
  { kind: 11, role: 2, gain: [0.46, 0.78], size: [0.036, 0.066], blend: 0.18, speed: 0 },
  { kind: 1, role: 3, gain: [0.30, 0.54], size: [0.034, 0.062], blend: 0.22, speed: 0 },
  { kind: 11, role: 4, gain: [0.80, 1.15], size: [0.048, 0.086], blend: 0.12, speed: 0 },
  { kind: 3, role: 0, gain: [0.12, 0.26], size: [0.030, 0.054], blend: 0.20, speed: 0 },
  { kind: 2, role: 2, gain: [1.05, 1.48], size: [0.036, 0.060], blend: 0.14, speed: 0 },
];

// 着色器坐标系：X=车长 Y=车高 Z=车宽
// 尺寸按 lucky 的取景重新标定：车长约 11 个单位，落在星云画廊环（半径 ≥6.8）之内。
export const CAR_SCALE = 2.2;
export const CAR_BASE_Y = 2.3;

// 车体尺寸（着色器坐标系），由模型包围盒换算而来。着色器里的流光扫掠与星云避让需要用到。
export const CAR_HALF_LENGTH = 5.51;
export const CAR_HALF_WIDTH = 2.47;
export const CAR_HEIGHT = 3.41;
export const CAR_CENTER_Y = CAR_BASE_Y + CAR_HEIGHT / 2;

// 星云态下车形粒子相对树体外观的补偿：车形要在整片星云里读得出来
export const CAR_GAIN_BOOST = 1.6;
export const CAR_SIZE_BOOST = 1.3;

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 解码量化点云，返回以米为单位的坐标、法线 y 分量与材质类别。 */
export function decodeCarPoints(meta, posB64, clsB64, nyB64) {
  const posBytes = b64ToBytes(posB64);
  const raw = new Int16Array(posBytes.buffer, 0, posBytes.byteLength >> 1);
  const cls = b64ToBytes(clsB64);
  const ny = new Int8Array(b64ToBytes(nyB64).buffer);
  const count = meta.count;
  const quant = meta.quant;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) pos[i] = (raw[i] / 32767) * quant;
  return { pos, cls, ny, count, boundsMin: meta.boundsMin, boundsMax: meta.boundsMax };
}

/** 车体在着色器坐标系下的包围盒（供着色器常量与相机取景使用）。 */
export function carExtents(car) {
  const lenZ = (car.boundsMax[2] - car.boundsMin[2]) * CAR_SCALE;
  const height = (car.boundsMax[1] - car.boundsMin[1]) * CAR_SCALE;
  const width = (car.boundsMax[0] - car.boundsMin[0]) * CAR_SCALE;
  return { length: lenZ, height, width, halfLength: lenZ / 2, halfWidth: width / 2 };
}

/**
 * 为 count 个树体粒子分配车形目标。
 * 按材质类别分层采样，保证降采样时灯组、棱线这类关键特征不被整体丢掉。
 * 返回 { pos: Float32Array(count*3), spec: Float32Array(count*4), look: Array(count) }
 *   spec = [role, gain, size, kind]
 */
export function buildCarTargets(car, count, rng) {
  const buckets = Array.from({ length: CAR_CLASS_LOOK.length }, () => []);
  for (let i = 0; i < car.count; i++) {
    const c = car.cls[i];
    if (c < buckets.length) buckets[c].push(i);
  }
  const total = car.count;
  // 各类别配额：按原始占比分配，余数补给最大的类别
  const quota = buckets.map((b) => Math.round((b.length / total) * count));
  let assigned = quota.reduce((a, b) => a + b, 0);
  const order = buckets.map((b, i) => i).sort((a, b) => buckets[b].length - buckets[a].length);
  let k = 0;
  while (assigned !== count) {
    const idx = order[k % order.length];
    if (assigned < count) { quota[idx]++; assigned++; } else if (quota[idx] > 0) { quota[idx]--; assigned--; }
    k++;
  }

  const zCenter = (car.boundsMin[2] + car.boundsMax[2]) / 2;
  const yMin = car.boundsMin[1];
  const pos = new Float32Array(count * 3);
  const spec = new Float32Array(count * 4);
  const look = new Array(count);
  let out = 0;
  for (let c = 0; c < buckets.length; c++) {
    const bucket = buckets[c];
    const take = quota[c];
    if (!bucket.length || take <= 0) continue;
    const clsLook = CAR_CLASS_LOOK[c];
    for (let j = 0; j < take; j++) {
      // 均匀步进覆盖整类，重复采样时加一点抖动避免完全重合
      const src = bucket[Math.min(bucket.length - 1, Math.floor((j + rng.rand()) * bucket.length / take))];
      const mx = car.pos[src * 3] + rng.normal(0, 0.004);
      const my = car.pos[src * 3 + 1] + rng.normal(0, 0.004);
      const mz = car.pos[src * 3 + 2] + rng.normal(0, 0.004);
      pos[out * 3] = (mz - zCenter) * CAR_SCALE;
      pos[out * 3 + 1] = CAR_BASE_Y + (my - yMin) * CAR_SCALE;
      pos[out * 3 + 2] = mx * CAR_SCALE;
      // 用法线朝向给一点明暗，帮助读出车身形体
      const shade = 0.76 + 0.30 * (car.ny[src] / 127 * 0.5 + 0.5);
      spec[out * 4] = clsLook.role;
      spec[out * 4 + 1] = rng.between(clsLook.gain[0], clsLook.gain[1]) * shade;
      spec[out * 4 + 2] = rng.between(clsLook.size[0], clsLook.size[1]);
      spec[out * 4 + 3] = clsLook.kind;
      look[out] = clsLook;
      out++;
    }
  }
  return { pos, spec, look };
}
