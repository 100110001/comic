import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { config } from "../config.ts";
import { isReadOnly } from "../db/storage.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
import { acquireLocalMaintenanceLock } from "../utils/local-maintenance-lock.ts";

import {
  ORIGINAL,
  isImage,
  readEntries,
  chapterFiles,
  readChapters,
} from "../utils/comic-layout.ts";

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
    console.warn("目录冲突，保留原件: " + source);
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
    console.log((dryRun ? "[预览] " : "") + "迁入: " + source + " → " + dest);
    report?.({ action: "move", source, target: dest });
    if (!dryRun) {
      if (fs.existsSync(dest)) throw Error("目标已存在，停止整理");
      fs.renameSync(source, dest);
    }
  }
  if (images.length) {
    const dest = path.join(original, LOOSE_CHAPTER);
    console.log(
      (dryRun ? "[预览] " : "") +
        "散图归章: " +
        dest +
        " (" +
        images.length +
        " 张)",
    );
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

function main() {
  const { values, tokens } = parseArgs({
    tokens: true,
    options: {
      root: { type: "string" },
      comic: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  for (const name of ["root", "comic"]) {
    if (
      tokens.filter((token) => token.kind === "option" && token.name === name)
        .length > 1
    )
      throw new Error(`--${name} 不能重复提供`);
  }
  if (values.help) {
    console.log(
      "用法: comics:organize [--root <漫画库> | --comic <漫画目录>] [--dry-run]\n默认使用 COMIC_ROOT；章节迁入 original，漫画根散图迁入 original/默认。不会同步数据库。",
    );
    return;
  }
  if (values.root !== undefined && values.comic !== undefined)
    throw new Error("--root 与 --comic 不能同时使用");
  const root = directory(values.comic ?? values.root ?? config.comicRoot);
  const targets =
    values.comic !== undefined
      ? [root]
      : fs
          .readdirSync(root, { withFileTypes: true })
          .filter(
            (e) =>
              e.isDirectory() && !e.isSymbolicLink() && !e.name.startsWith("."),
          )
          .map((e) => path.join(root, e.name));
  let issues = 0;
  for (const target of targets) {
    try {
      issues += organizeComic(target, values["dry-run"]);
    } catch (err) {
      logFailure("maintenance.organize", err);
      issues++;
    }
  }
  console.log(
    `${values["dry-run"] ? "预览" : "整理"}完成: ${targets.length} 个漫画目录，${issues} 项冲突或错误`,
  );
  if (issues) process.exitCode = 1;
}

if (import.meta.main) {
  try {
    const release = acquireLocalMaintenanceLock();
    try {
      main();
    } finally {
      release();
    }
  } catch (err) {
    process.exitCode = 1;
    logFailure("maintenance.organize", err);
    try {
      console.error(
        "整理失败，请核对参数、目录权限、冲突及本地维护锁；详见安全错误日志与 docs/commands.md",
      );
    } catch {
      // 输出故障不能改变失败状态或阻止日志收尾。
    }
  }
  if (process.exitCode === 1)
    void localLog.flush().finally(() => process.exit(1));
}
