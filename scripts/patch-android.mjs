/**
 * 在 `npx cap add android` 之前，把自定义的 Android 资源与原生改动打进 Capacitor 模板包。
 *
 * 背景：CI 里 `npx cap add android` 会从 @capacitor/cli 的 android-template.tar.gz 解出
 * 默认的 Capacitor 模板。以下改动必须落在模板里，才能被 `cap add` 带进产物：
 *
 *   1. android-icons/mipmap-*   启动图标（#232323 底 + 极氪 001，前景/背景/圆形/传统各密度）
 *   2. android-icons/values     图标底色、深色主题与透明状态栏样式
 *   3. android-icons/drawable*  深色启动图 splash.png（替换模板白底，避免启动闪白）
 *   4. scripts/native/MainActivity.java
 *                               状态栏融合（edge-to-edge）+ 把真实窗口安全区注入页面
 *                               （WebView M136 之前 env(safe-area-inset-*) 为 0）
 *
 * 做法：解包模板 -> 覆盖上述文件 -> 重新打包覆盖原 tar.gz。
 * 幂等：每次都从干净模板重建，不存在叠加问题。
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICON_DIR = path.join(ROOT, 'android-icons');
const JAVA_SRC = path.join(ROOT, 'scripts/native/MainActivity.java');
const TEMPLATE = path.join(ROOT, 'node_modules/@capacitor/cli/assets/android-template.tar.gz');
const CLI_PKG = path.join(ROOT, 'node_modules/@capacitor/cli/package.json');

if (!fs.existsSync(TEMPLATE)) {
  console.log('[android-patch] 未找到 Capacitor Android 模板，跳过注入');
  process.exit(0);
}

// tar 是 @capacitor/cli 的依赖，优先从它的位置解析，兼容 npm 未提升到顶层的情况
let tar;
try {
  tar = createRequire(CLI_PKG)('tar');
} catch {
  tar = createRequire(import.meta.url)('tar');
}

const WORK = path.join(ROOT, 'node_modules/.cache/lucky-android-patch');
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });

await tar.extract({ file: TEMPLATE, cwd: WORK, preservePaths: false });

const RES = path.join(WORK, 'app/src/main/res');
if (!fs.existsSync(RES)) {
  console.log('[android-patch] 模板结构异常，未找到 res 目录，跳过注入');
  process.exit(0);
}

const patched = [];

if (fs.existsSync(ICON_DIR)) {
  for (const dir of fs.readdirSync(ICON_DIR)) {
    if (!dir.startsWith('mipmap-') && !dir.startsWith('drawable')) continue;
    // values/ 由下面的单独分支处理
    const src = path.join(ICON_DIR, dir);
    if (!fs.statSync(src).isDirectory()) continue;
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
}

if (fs.existsSync(JAVA_SRC)) {
  // 模板里的包名是 com.getcapacitor.myapp；cap add 会把它复制到 appId 对应的目录并改写 package 行
  const activityDst = path.join(WORK, 'app/src/main/java/com/getcapacitor/myapp/MainActivity.java');
  if (fs.existsSync(activityDst)) {
    fs.copyFileSync(JAVA_SRC, activityDst);
    patched.push('MainActivity.java');
  } else {
    console.log('[android-patch] 未找到模板 MainActivity.java，跳过状态栏融合注入');
  }
}

// 版本号：Capacitor 模板固定是 1 / 1.0，覆盖安装时需要递增 versionCode
const GRADLE = path.join(WORK, 'app/build.gradle');
if (fs.existsSync(GRADLE)) {
  const VERSION_CODE = 3;
  const VERSION_NAME = '1.2';
  let gradle = fs.readFileSync(GRADLE, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${VERSION_CODE}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${VERSION_NAME}"`);
  fs.writeFileSync(GRADLE, gradle);
  patched.push(`version ${VERSION_NAME} (${VERSION_CODE})`);
}

const TMP_TGZ = path.join(ROOT, 'node_modules/.cache/lucky-android-template.tar.gz');
fs.mkdirSync(path.dirname(TMP_TGZ), { recursive: true });
await tar.create({ file: TMP_TGZ, cwd: WORK, gzip: true, portable: true }, ['.']);
fs.copyFileSync(TMP_TGZ, TEMPLATE);
fs.rmSync(WORK, { recursive: true, force: true });

console.log('[android-patch] 已注入 Capacitor 模板:', patched.join(', '));
