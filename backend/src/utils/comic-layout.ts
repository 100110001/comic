import fs from "node:fs";
import path from "node:path";

export const ORIGINAL = "original";
const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);

export function isImage(entry: fs.Dirent) {
  return (
    entry.isFile() && IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())
  );
}

export function readEntries(dir: string) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  if (entries.some((e) => e.isSymbolicLink())) throw Error("书库内不支持链接");
  return entries;
}

export function chapterFiles(dir: string) {
  const entries = readEntries(dir);
  if (entries.some((e) => e.isDirectory()))
    throw Error("original 下的章节不能再包含子目录");
  return entries.filter(isImage).map((e) => e.name);
}

// 扫描和改名共用同一入口。混合结构必须整次拒绝，避免把漏扫内容当作缺失。
export function readChapters(book: string) {
  const entries = readEntries(book);
  const dirs = entries.filter((e) => e.isDirectory());
  if (dirs.length !== 1 || dirs[0]?.name !== ORIGINAL || entries.some(isImage))
    throw Error("请先整理为 漫画/original/章节/图片，再重新扫描");
  const original = path.join(book, ORIGINAL);
  const children = readEntries(original);
  if (children.some(isImage)) throw Error("original 下的图片必须放入章节目录");
  const dirsInOriginal = children.filter((e) => e.isDirectory());
  if (!dirsInOriginal.length) throw Error("original 下缺少章节目录");
  return dirsInOriginal.map((e) => {
    const dir = path.join(original, e.name);
    return { name: e.name, path: dir, files: chapterFiles(dir) };
  });
}
