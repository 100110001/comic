import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve, join } from "node:path";

const sdkPath = process.argv[2] || process.env.FLUTTER_ROOT;
if (!sdkPath) throw new Error("请指定 Flutter SDK 目录或设置 FLUTTER_ROOT");
const sdk = resolve(sdkPath);
const app = resolve(import.meta.dirname, "../../app");
const lib = join(app, "lib");
const assets = resolve(import.meta.dirname, "../src/assets");
const licenses = resolve(import.meta.dirname, "../public/licenses");
const artifacts = join(sdk, "bin/cache/artifacts");
const fonts = join(artifacts, "material_fonts");

// 从同一个 SDK 中读取图标声明和字体，避免升级后码位错配。
const source = readFileSync(join(sdk, "packages/flutter/lib/src/material/icons.dart"), "utf8");
const declarations = new Map();
for (const [, name, hex] of source.matchAll(
  /static const IconData (\w+)\s*=\s*IconData\(\s*0x([\da-f]+)/gi,
)) {
  declarations.set(name, parseInt(hex, 16));
}
const icons = new Set();
for (const file of readdirSync(lib, { recursive: true })) {
  if (!file.endsWith(".dart")) continue;
  const dart = readFileSync(join(lib, file), "utf8");
  for (const [, name] of dart.matchAll(/\bIcons\.(\w+)/g)) icons.add(name);
}
const codepoints = {};
for (const name of [...icons].sort()) {
  if (!declarations.has(name)) throw new Error("SDK 缺少 Icons." + name);
  codepoints[name] = declarations.get(name);
}
if (!icons.size) throw new Error("未找到 Flutter 图标");
const result = spawnSync(
  join(artifacts, "engine/windows-x64/font-subset.exe"),
  [join(assets, "MaterialIcons.otf"), join(fonts, "materialicons-regular.otf")],
  { cwd: app, input: Object.values(codepoints).join(" "), encoding: "utf8", windowsHide: true },
);
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(result.stderr || result.stdout);
writeFileSync(join(assets, "icons.json"), JSON.stringify(codepoints, null, 2) + "\n");
mkdirSync(licenses, { recursive: true });
copyFileSync(join(fonts, "materialicons_license.txt"), join(licenses, "MaterialIcons.txt"));
copyFileSync(join(app, "assets/fonts/OFL.txt"), join(licenses, "NotoSansSC.txt"));
console.log("已同步图标数量", icons.size);
