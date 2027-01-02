import fs from "node:fs";
import path from "node:path";
import { config } from "../../config.ts";
import { isReadOnly } from "../../db/storage.ts";
import { logFailure } from "../../utils/failure-log.ts";
import { acquireLocalMaintenanceLock } from "../../utils/local-maintenance-lock.ts";

import {
  ORIGINAL,
  isImage,
  readEntries,
  chapterFiles,
  readChapters,
} from "../../utils/comic-layout.ts";

// 散图在原索引中的章名固定为“默认”。显式迁入同名实体目录才能复用原章和图片 ID。
const LOOSE_CHAPTER = "默认";

function directory(target: string): string {
  if (!target) throw new Error("请设置 COMIC_ROOT 或指定 --root / --comic");
  const resolved = path.resolve(target);
  const stat = fs.lstatSync(resolved);
  if (stat.isSymbolicLink() || !stat.isDirectory())
    throw new Error(`目标不是普通目录: ${resolved}`);
  return fs.realpathSync(resolved);
}

export interface OrganizeEvent {
  action:
    | "move"
    | "remove-empty-directory"
    | "group-images"
    | "conflict"
    | "skip";
  source: string;
  target?: string;
  count?: number;
}

export function organizeComic(
  target: string,
  dryRun: boolean,
  report?: (event: OrganizeEvent) => void,
): number {
  if (!dryRun && isReadOnly()) throw new Error("只读模式禁止移动漫画文件");
  const comic = directory(target);
  const entries = readEntries(comic);
  const chapters = entries.filter((e) => e.isDirectory());
  const images = entries.filter(isImage);
  const original = path.join(comic, ORIGINAL);
  function conflict(source: string) {
    report?.({ action: "conflict", source });
    return 1;
  }

  // 不向已有 original 中合并。先检查整本，避免遇到冲突时只迁入一半。
  if (entries.some((e) => e.name.toLowerCase() === ORIGINAL)) {
    if (
      chapters.length !== 1 ||
      chapters[0]?.name !== ORIGINAL ||
      images.length
    )
      return conflict(comic);
    readChapters(comic);
    return 0;
  }
  if (!chapters.length && !images.length) return conflict(comic);
  if (images.length && chapters.some((e) => e.name === LOOSE_CHAPTER))
    return conflict(comic);
  for (const chapter of chapters) chapterFiles(path.join(comic, chapter.name));

  if (!dryRun) fs.mkdirSync(original);
  for (const chapter of chapters) {
    const source = path.join(comic, chapter.name);
    const dest = path.join(original, chapter.name);
    report?.({ action: "move", source, target: dest });
    if (!dryRun) {
      if (fs.existsSync(dest)) throw Error("目标已存在，停止整理");
      fs.renameSync(source, dest);
    }
  }
  if (images.length) {
    const dest = path.join(original, LOOSE_CHAPTER);
    report?.({
      action: "group-images",
      source: comic,
      target: dest,
      count: images.length,
    });
    if (!dryRun) {
      fs.mkdirSync(dest);
      for (const image of images) {
        const file = path.join(dest, image.name);
        if (fs.existsSync(file)) throw Error("目标已存在，停止整理");
        fs.renameSync(path.join(comic, image.name), file);
      }
    }
  }
  return 0;
}

export function organize(
  input: { root?: string; comic?: string; dryRun: boolean },
  report?: (event: OrganizeEvent) => void,
) {
  if (input.comic !== undefined && input.root !== undefined)
    throw new Error("不能同时指定书库和单本漫画");
  const release = acquireLocalMaintenanceLock();
  try {
    const root = directory(input.comic ?? input.root ?? config.comicRoot);
    const targets =
      input.comic !== undefined
        ? [root]
        : fs
            .readdirSync(root, { withFileTypes: true })
            .filter(
              (e) =>
                e.isDirectory() &&
                !e.isSymbolicLink() &&
                !e.name.startsWith("."),
            )
            .map((e) => path.join(root, e.name));
    let issues = 0;
    for (const target of targets) {
      try {
        issues += organizeComic(target, input.dryRun, report);
      } catch (err) {
        logFailure("maintenance.organize", err);
        issues++;
      }
    }

    return { directories: targets.length, issues };
  } finally {
    release();
  }
}
