/**
 * 在 `npx cap add android` 之前，把自定义启动图标打进 Capacitor 的 Android 模板包。
 *
 * 背景：CI 里 `npx cap add android` 会从 @capacitor/cli 的 android-template.tar.gz
 * 解出默认的 Capacitor 图标。之前没有任何一步把 android-icons/ 拷进产物，
 * 导致装出来的 APK 用的是 Capacitor 占位图。
 *
 * 做法：解包模板 -> 用 android-icons/ 覆盖 res 下的 mipmap 与 values ->
 *       重新打包覆盖原 tar.gz。这样 cap add 出来的工程自带我们的图标。
 *
 * 幂等：每次都从干净模板重建，不存在叠加问题。
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICON_DIR = path.join(ROOT, 'android-icons');
const TEMPLATE = path.join(ROOT, 'node_modules/@capacitor/cli/assets/android-template.tar.gz');
const CLI_PKG = path.join(ROOT, 'node_modules/@capacitor/cli/package.json');

if (!fs.existsSync(TEMPLATE)) {
  console.log('[icons] 未找到 Capacitor Android 模板，跳过图标注入');
  process.exit(0);
}
if (!fs.existsSync(ICON_DIR)) {
  console.log('[icons] 未找到 android-icons/，跳过图标注入');
  process.exit(0);
}

// tar 是 @capacitor/cli 的依赖，优先从它的位置解析，兼容 npm 未提升到顶层的情况
let tar;
try {
  tar = createRequire(CLI_PKG)('tar');
} catch {
  tar = createRequire(import.meta.url)('tar');
}

const WORK = path.join(ROOT, 'node_modules/.cache/lucky-icon-patch');
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });

await tar.extract({ file: TEMPLATE, cwd: WORK, preservePaths: false });

const RES = path.join(WORK, 'app/src/main/res');
if (!fs.existsSync(RES)) {
  console.log('[icons] 模板结构异常，未找到 res 目录，跳过图标注入');
  process.exit(0);
}

const patched = [];
for (const dir of fs.readdirSync(ICON_DIR)) {
  if (!dir.startsWith('mipmap-')) continue;
  const src = path.join(ICON_DIR, dir);
  const dst = path.join(RES, dir);
  fs.mkdirSync(dst, { recursive: true });
  for (const file of fs.readdirSync(src)) {
    fs.copyFileSync(path.join(src, file), path.join(dst, file));
  }
  patched.push(dir);
}

const valuesSrc = path.join(ICON_DIR, 'values');
if (fs.existsSync(valuesSrc)) {
  const valuesDst = path.join(RES, 'values');
  fs.mkdirSync(valuesDst, { recursive: true });
  for (const file of fs.readdirSync(valuesSrc)) {
    fs.copyFileSync(path.join(valuesSrc, file), path.join(valuesDst, file));
  }
  patched.push('values');
}

const TMP_TGZ = path.join(ROOT, 'node_modules/.cache/lucky-android-template.tar.gz');
fs.mkdirSync(path.dirname(TMP_TGZ), { recursive: true });
await tar.create({ file: TMP_TGZ, cwd: WORK, gzip: true, portable: true }, ['.']);
fs.copyFileSync(TMP_TGZ, TEMPLATE);
fs.rmSync(WORK, { recursive: true, force: true });

console.log('[icons] 已注入启动图标到 Capacitor 模板:', patched.join(', '));
