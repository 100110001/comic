import fs from "fs";
import path from "path";
import { randomUUID } from "node:crypto";
import { notify, type Observer } from "./events.ts";
import { compareChapterTitle } from "../../utils/chapterSort.ts";

import { readChapters, readEntries } from "../../utils/comic-layout.ts";
import { config } from "../../config.ts";
const COMIC_ROOT = config.comicRoot;

interface ImageFile {
  filename: string;
  path: string;
  width?: number | null;
  height?: number | null;
}

interface Chapter {
  name: string;
  path: string;
  images: ImageFile[];
}

export interface Comic {
  name: string; // 原始文件夹名
  title: string; // 解析后的漫画名
  author: string | null;
  path: string;
  chapters: Chapter[];
}

// "[作者] 漫画名" → { author, title }
export function parseFolderName(name: string): {
  author: string | null;
  title: string;
} {
  const match = name.match(/^\[([^\]]+)\]\s*(.+)$/);
  if (match) return { author: match[1]!.trim(), title: match[2]!.trim() };
  return { author: null, title: name.trim() };
}

export function scanComics(root: string, observer?: Observer): Comic[] {
  if (!root || !fs.statSync(root).isDirectory()) {
    throw new Error(`漫画库目录无效: ${root || "未设置 COMIC_ROOT"}`);
  }
  // 入库路径保留配置入口，确保与静态 URL 及目录归属校验使用同一个根目录。
  root = path.resolve(root);
  const comics: Comic[] = [];
  const allDirs = readEntries(root)
    .filter((entry) => !entry.name.startsWith(".") && entry.isDirectory())
    .map((entry) => entry.name);
  const total = allDirs.length;

  for (let i = 0; i < allDirs.length; i++) {
    const comicName = allDirs[i]!;
    notify(observer, { type: "scan", current: i + 1, total, title: comicName });

    const comic = scanBook(path.join(root, comicName));
    if (comic) comics.push(comic);
  }
  return comics;
}

export function scanBook(comicPath: string): Comic | null {
  const comicName = path.basename(comicPath);
  const { author, title } = parseFolderName(comicName);
  const chapters = readChapters(comicPath)
    .filter((chapter) => chapter.files.length > 0)
    .sort((a, b) => compareChapterTitle(a.name, b.name));
  if (!chapters.length) return null;
  return {
    name: comicName,
    title,
    author,
    path: comicPath,
    chapters: chapters.map((chapter) => ({
      name: chapter.name,
      path: chapter.path,
      images: chapter.files.sort().map((filename) => ({
        filename,
        path: path.join(chapter.path, filename),
        width: null,
        height: null,
      })),
    })),
  };
}

const OUTPUT = path.join(import.meta.dirname, "../../../data/scan.json");

export function saveScan(comics: Comic[]) {
  const contents = JSON.stringify(comics, null, 2);
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  const temporary = `${OUTPUT}.${randomUUID()}.tmp`;
  let owned = false;
  try {
    const file = fs.openSync(temporary, "wx");
    owned = true;
    try {
      fs.writeFileSync(file, contents, "utf-8");
      fs.fsyncSync(file);
    } finally {
      fs.closeSync(file);
    }
    // 同目录写完再发布；写入失败不能截断上一份可读快照。
    fs.renameSync(temporary, OUTPUT);
  } finally {
    try {
      if (owned) fs.rmSync(temporary, { force: true });
    } catch {
      // 保留原写入/发布错误；清理失败可能留下本次独立临时文件。
    }
  }
}

export function scan(observer?: Observer) {
  const comics = scanComics(COMIC_ROOT, observer);

  saveScan(comics);
  notify(observer, { type: "snapshot", comics, path: OUTPUT });
  return comics;
}
