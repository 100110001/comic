import fs from "fs";
import path from "path";
import { randomUUID } from "node:crypto";
import { progress, done } from "../utils/progress.ts";
import { compareChapterTitle } from "../utils/chapterSort.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
import { acquireLocalMaintenanceLock } from "../utils/local-maintenance-lock.ts";

import { readChapters, readEntries } from "../utils/comic-layout.ts";
import { config } from "../config.ts";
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

export function scanComics(root: string): Comic[] {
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
    progress("扫描", i + 1, total, comicName.slice(0, 40));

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

function printTree(comics: Comic[]) {
  let totalChapters = 0;
  let totalImages = 0;

  for (const comic of comics) {
    const authorTag = comic.author ? ` (${comic.author})` : "";
    console.log(`\n📚 ${comic.title}${authorTag}`);
    for (const chapter of comic.chapters) {
      console.log(`  📂 ${chapter.name}  (${chapter.images.length} 张)`);
      totalChapters++;
      totalImages += chapter.images.length;
    }
  }

  console.log(`\n─────────────────────────────`);
  console.log(
    `漫画: ${comics.length}  章节: ${totalChapters}  图片: ${totalImages}`,
  );
}

const OUTPUT = path.join(import.meta.dirname, "../../data/scan.json");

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

export function scan() {
  const comics = scanComics(COMIC_ROOT);
  done("扫描完成");
  printTree(comics);

  saveScan(comics);
  console.log(`已保存到 ${OUTPUT}`);
  return comics;
}

if (import.meta.main) {
  try {
    if (process.argv.length > 2) {
      process.exitCode = 1;
      console.error("用法: scan（不接受参数）");
    } else {
      const release = acquireLocalMaintenanceLock();
      try {
        scan();
      } finally {
        release();
      }
    }
  } catch (err) {
    process.exitCode = 1;
    logFailure("maintenance.scan", err);
    try {
      console.error(
        "扫描失败，请核对漫画库目录、访问权限、快照写入空间及本地维护锁；详见 docs/commands.md",
      );
    } catch {
      // 日志输出失败不能改变失败退出状态。
    }
    void localLog.flush().finally(() => process.exit(1));
  }
}
