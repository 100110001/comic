import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { config } from "../config.ts";
import { isImage, readEntries, ORIGINAL } from "../utils/comic-layout.ts";
import type { ImportLocation } from "../contracts/comic-import.ts";

export class ImportIssue extends Error {}
export function check(value: unknown, reason: string): asserts value {
  if (!value) throw new ImportIssue(reason);
}
export const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const pageSize = 40;

function contains(root: string, file: string) {
  const part = path.relative(root, file);
  return (
    !path.isAbsolute(part) && part !== ".." && !part.startsWith(".." + path.sep)
  );
}

export function directory(file: string) {
  const stat = fs.lstatSync(file);
  check(stat.isDirectory() && !stat.isSymbolicLink(), "不是普通目录或存在链接");
  return fs.realpathSync(file);
}

export function checkName(name: string) {
  check(
    name.length > 0 &&
      name.length <= 255 &&
      !name.startsWith(".") &&
      !/[\\/:*?"<>|]/.test(name) &&
      !/[. ]$/.test(name) &&
      !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name),
    "目录名或文件名不支持",
  );
}

function roots() {
  const list = z
    .array(z.string().min(1))
    .max(32)
    .parse(JSON.parse(process.env.COMIC_IMPORT_ROOTS || "[]"));
  return [
    ...new Set(
      list.map((raw) => {
        check(
          path.isAbsolute(raw) && !/^[/\\]{2}/.test(raw),
          "来源必须为本机绝对路径",
        );
        const dir = path.resolve(raw);
        check(path.dirname(dir) !== dir, "不能选择磁盘根目录");
        checkName(path.basename(dir));
        return dir;
      }),
    ),
  ];
}

export function children(dir: string) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(
      (e) => e.isDirectory() && !e.isSymbolicLink() && !e.name.startsWith("."),
    )
    .map((e) => path.join(dir, e.name))
    .sort();
}

// 浏览器只往返目录标识。每一级重新枚举实际子目录，不将请求参数拼成路径。
export function resolveSource(trail: string[]) {
  const allowed = roots();
  if (!trail.length) return { dir: "", label: "导入来源", folders: allowed };
  const root = allowed.find((p) => digest(p) === trail[0]);
  check(root && config.library.root, "请重新选择来源");
  const base = directory(root);
  const target = fs.realpathSync(config.library.root);
  check(
    fs.statSync(target).isDirectory() &&
      !contains(base, target) &&
      !contains(target, base),
    "来源与书库不能重叠",
  );
  let dir = root;
  for (const id of trail.slice(1)) {
    const next = children(dir).find((p) => digest(p) === id);
    check(
      next &&
        path.basename(next).toLowerCase() !== ORIGINAL &&
        contains(base, directory(next)),
      "来源已变化",
    );
    dir = next;
  }
  // original 只是标准布局里的容器，不能当作一批漫画继续下钻。
  const subs = children(dir);
  check(path.basename(dir).toLowerCase() !== ORIGINAL, "请直接选择漫画目录");
  return {
    dir,
    label: path.basename(dir),
    folders: subs.filter((p) => path.basename(p).toLowerCase() !== ORIGINAL),
  };
}

export function candidates({ trail, mode, offset }: ImportLocation) {
  const { dir, label, folders } = resolveSource(trail);
  check(mode === "browse" || dir, "请先选择来源");
  const paths = mode === "book" ? [dir] : folders;
  check(
    offset % pageSize === 0 && (offset === 0 || offset < paths.length),
    "目录分页已变化",
  );
  return {
    label,
    paths: paths.slice(offset, offset + pageSize),
    allPaths: paths,
    total: paths.length,
  };
}

function entries(dir: string) {
  directory(dir);
  const list = readEntries(dir);
  check(
    !list.some((f) =>
      /\.(part|tmp|crdownload|download|partial)$/i.test(f.name),
    ),
    "存在下载临时文件，请下载完成后重试",
  );
  return list;
}
export function sourceChapters(dir: string) {
  const items = entries(dir);
  const folders = items.filter((f) => f.isDirectory());
  const loose = items.filter(isImage);
  const standard = folders.some((f) => f.name === ORIGINAL);
  check(
    !standard || (folders.length === 1 && !loose.length),
    "标准目录与散图或其他章节混用",
  );
  const parent = standard ? path.join(dir, ORIGINAL) : dir;
  const list = standard ? entries(parent) : items;
  check(!standard || !list.some(isImage), "original 下需要章节目录");
  const groups = list
    .filter((f) => f.isDirectory())
    .map((f) => {
      checkName(f.name);
      const folder = path.join(parent, f.name);
      const files = entries(folder);
      check(
        !files.some((e) => e.isDirectory()),
        "目录层级过深，请选择正确的漫画目录",
      );
      return {
        name: f.name,
        folder,
        files: files
          .filter(isImage)
          .map((e) => e.name)
          .sort(),
      };
    });
  if (loose.length)
    groups.push({
      name: "默认",
      folder: dir,
      files: loose.map((e) => e.name).sort(),
    });
  check(
    groups.length &&
      groups.every((g) => g.files.length > 0 && g.files.length <= 65536),
    "空章节、没有图片或章节页数超限",
  );
  const names = groups.map((g) => g.name.toLowerCase());
  check(
    new Set(names).size === groups.length,
    "章节名冲突，请先核对默认章及大小写",
  );
  return {
    normalize: !standard,
    groups: groups.sort((a, b) => (a.name < b.name ? -1 : 1)),
  };
}
