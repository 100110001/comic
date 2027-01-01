import { prepareRows } from "../db/sqlite.ts";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.ts";
import type { LibraryPaths } from "../utils/library-paths.ts";
import { withImportLock } from "../utils/import-lock.ts";
import type { HealthResult } from "../contracts/maintenance-result.ts";

import { ORIGINAL, isImage } from "../utils/comic-layout.ts";
import { parseFolderName } from "./scan.ts";

interface Row {
  chapter: number;
  title: string;
  name: string;
  path: string | null;
  source: string | null;
  cover?: string | null;
}
export function auditLibrary(
  library: LibraryPaths,
  rows: Pick<Row, "chapter" | "name" | "title" | "path" | "source" | "cover">[],
): HealthResult {
  const root = library.root;
  if (!root || !fs.statSync(root).isDirectory())
    throw Error("无法读取漫画根目录");
  const counts = new Map<string, number>();
  const buckets = new Map<string, HealthResult["items"]>();
  const report = (kind: string, file: string, advice: string) => {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    const bucket = buckets.get(kind) ?? [];
    if (bucket.length < 200)
      bucket.push({ kind, file: file.slice(0, 250), advice });
    buckets.set(kind, bucket);
  };
  const key = (value: string) =>
    process.platform === "win32" ? value.toLowerCase() : value;
  const disk = new Set<string>(),
    indexed = new Set<string>(),
    unknown = new Set<string>();
  const empty = new Map<string, string>();
  const books = new Map<string, string>();
  function visit(dir: string, depth: number) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
    } catch {
      unknown.add(key(dir));
      report("无法检查", dir || ".", "核对挂载和目录读取权限");
      return;
    }
    const chapter =
      depth === 3 && dir.split("/")[1] === ORIGINAL && !dir.startsWith(".");
    if (
      depth === 1 &&
      !dir.startsWith(".") &&
      !entries.some((e) => e.name === ORIGINAL && e.isDirectory())
    )
      report("异常目录", dir, "缺少 original 目录，请先预览目录整理");
    if (
      depth === 2 &&
      dir.split("/")[1] === ORIGINAL &&
      !entries.some((e) => e.isDirectory())
    )
      report("异常目录", dir, "original 下缺少章节目录");
    const numbers: number[] = [];
    let directImages = 0;
    let skippedLink = false;
    for (const entry of entries) {
      const file = dir ? dir + "/" + entry.name : entry.name;
      if (entry.isSymbolicLink() || depth >= 12) {
        skippedLink = true;
        unknown.add(key(file));
        report("无法检查", file, "链接或嵌套过深，人工核对");
        continue;
      }
      if (entry.isDirectory()) {
        if (depth === 0) {
          const { author, title } = parseFolderName(entry.name);
          const id = JSON.stringify([author, title]).toLowerCase();
          const first = books.get(id);
          if (first)
            report("疑似重复", file, "对照同名目录 " + first.slice(0, 64));
          else books.set(id, file);
        }
        if ((depth === 1 && entry.name !== ORIGINAL) || chapter)
          report("异常目录", file, "请使用 漫画/original/章节/图片 层级");
        visit(file, depth + 1);
        continue;
      }
      if (!isImage(entry)) continue;
      directImages++;
      disk.add(key(file));
      if (!chapter) report("异常目录", file, "核对扫描层级与隐藏目录");
      const match = /^(\d{1,9})\./.exec(entry.name);
      if (match) numbers.push(Number(match[1]));
    }
    // 扫描器仅将章目录的直接图片入库。嵌套原图不能使本章变为可读。
    if (chapter && !skippedLink && directImages === 0) empty.set(key(dir), dir);
    numbers.sort((a, b) => a - b);
    for (let i = 1; i < numbers.length; i++)
      if (numbers[i]! > numbers[i - 1]! + 1)
        report(
          "疑似缺页",
          dir,
          `核对 ${numbers[i - 1]} 至 ${numbers[i]} 之间的编号`,
        );
  }
  visit("", 0);
  for (const row of rows) {
    if (row.source && !library.owns(row.source)) continue;
    const relative = library.resolve(row.path)?.relative;
    if (!relative) {
      if (row.path) report("无法检查", row.title, "图片路径归属不明");
      else if (row.source || library.resolve(row.cover ?? null)) {
        const name =
          (library.resolve(row.cover ?? null)?.relative.split("/")[0] ??
            row.title) +
          "/" +
          ORIGINAL +
          "/" +
          row.name;
        empty.set(key(name), name);
      }
      continue;
    }
    const file = key(relative);
    indexed.add(file);
    if (!disk.has(file)) {
      const parts = file.split("/");
      if (
        !unknown.has("") &&
        !parts.some((_, i) => unknown.has(parts.slice(0, i + 1).join("/")))
      )
        report("失效索引", relative, "检查原件、目录改名和挂载");
    }
  }
  for (const name of empty.values()) report("空章节", name, "检查章节内图片");
  for (const file of disk)
    if (!indexed.has(file))
      report("未入库图片", file, "核对目录结构后再预览同步");
  // 先为每个异常分类保留样例，避免一种异常占满报告。
  const samples: HealthResult["items"] = [];
  let budget = 245 * 1024;
  for (let i = 0; i < 200 && samples.length < 200; i++) {
    for (const group of buckets.values()) {
      const item = group[i];
      if (!item || samples.length >= 200) continue;
      const cost = Buffer.byteLength(JSON.stringify(item)) + 1;
      if (cost > budget) continue;
      budget -= cost;
      samples.push(item);
    }
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return {
    readOnly: true,
    total,
    truncated: total > samples.length,
    items: samples,
    groups: [...counts].map(([kind, count]) => ({ kind, count })),
    images: disk.size,
  };
}

export async function libraryHealth() {
  return withImportLock("read", (sqlite) => {
    const rows = prepareRows<[], Row>(
      sqlite,
      "SELECT c.title, c.cover_path AS cover, c.source_root AS source, ch.id AS chapter, ch.title AS name, i.path FROM comics c JOIN chapters ch ON ch.comic_id=c.id LEFT JOIN image_paths i ON i.chapter_id=ch.id WHERE c.deleted_at IS NULL",
    ).all();
    return auditLibrary(config.library, rows);
  });
}
if (import.meta.main) {
  if (process.argv.length !== 2) throw Error("书库检查不接受参数");
  libraryHealth()
    .then((data) => console.log(JSON.stringify(data)))
    .catch(() => {
      console.error("书库检查失败，请核对目录、维护锁及数据库");
      process.exitCode = 1;
    });
}
