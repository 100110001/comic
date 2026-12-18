import fs from "fs";
import path from "path";
import { randomUUID } from "node:crypto";
import { progress, done } from "../utils/progress";
import { compareChapterTitle } from "../utils/chapterSort";
import { logFailure } from "../utils/failure-log";
import { localLog } from "../utils/local-log";
import { acquireLocalMaintenanceLock } from "../utils/local-maintenance-lock";

import { config } from "../config";
const COMIC_ROOT = config.comicRoot;
export const IMAGE_EXTS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".avif",
]);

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

function entryType(dir: string, entry: fs.Dirent): fs.Dirent | fs.Stats {
  // 链接仍按目标类型识别，普通文件与目录直接复用目录项信息。
  return entry.isSymbolicLink()
    ? fs.statSync(path.join(dir, entry.name))
    : entry;
}

function collectImages(dir: string, entries: fs.Dirent[]): ImageFile[] {
  return entries
    .filter((entry) => IMAGE_EXTS.has(path.extname(entry.name).toLowerCase()))
    .filter((entry) => entryType(dir, entry).isFile())
    .map((entry) => entry.name)
    .sort()
    .map((filename) => {
      const fullPath = path.join(dir, filename);
      return { filename, path: fullPath, width: null, height: null };
    });
}

export function scanComics(root: string): Comic[] {
  if (!root || !fs.statSync(root).isDirectory()) {
    throw new Error(`漫画库目录无效: ${root || "未设置 COMIC_ROOT"}`);
  }
  // 入库路径保留配置入口，确保与静态 URL 及目录归属校验使用同一个根目录。
  root = path.resolve(root);
  const comics: Comic[] = [];
  const allDirs = fs
    .readdirSync(root, { withFileTypes: true })
    .filter(
      (entry) =>
        !entry.name.startsWith(".") && entryType(root, entry).isDirectory(),
    )
    .map((entry) => entry.name);
  const total = allDirs.length;

  for (let i = 0; i < allDirs.length; i++) {
    const comicName = allDirs[i]!;
    progress("扫描", i + 1, total, comicName.slice(0, 40));

    const comicPath = path.join(root, comicName);
    const { author, title } = parseFolderName(comicName);
    const comic: Comic = {
      name: comicName,
      title,
      author,
      path: comicPath,
      chapters: [],
    };
    const entries = fs.readdirSync(comicPath, { withFileTypes: true });

    const rootImages = collectImages(comicPath, entries);
    if (rootImages.length > 0) {
      comic.chapters.push({
        name: "默认",
        path: comicPath,
        images: rootImages,
      });
    }

    const chapters = entries
      .filter((entry) => entryType(comicPath, entry).isDirectory())
      .sort((a, b) => compareChapterTitle(a.name, b.name));
    for (const { name: chapterName } of chapters) {
      const chapterPath = path.join(comicPath, chapterName);
      const images = collectImages(
        chapterPath,
        fs.readdirSync(chapterPath, { withFileTypes: true }),
      );
      if (images.length > 0) {
        comic.chapters.push({ name: chapterName, path: chapterPath, images });
      }
    }

    if (comic.chapters.length > 0) comics.push(comic);
  }

  return comics;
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

const OUTPUT = path.join(__dirname, "../../data/scan.json");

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

if (require.main === module) {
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
