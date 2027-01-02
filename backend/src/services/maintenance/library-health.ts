import type { AddRow } from "./report.ts";
import { compareChapterTitle } from "../../utils/chapterSort.ts";
import { prepareRows } from "../../db/sqlite.ts";
import fs from "node:fs";
import path from "node:path";
import { config } from "../../config.ts";
import type { LibraryPaths } from "../../utils/library-paths.ts";
import { withImportLock } from "../../utils/import-lock.ts";
import type { HealthResult } from "../../contracts/maintenance-result.ts";

import { ORIGINAL, isImage } from "../../utils/comic-layout.ts";
import { parseFolderName } from "./scan.ts";

interface Row {
  id?: number;
  sort?: number;
  chapter: number;
  title: string;
  name: string;
  path: string | null;
  source: string | null;
  cover?: string | null;
}
export function auditLibrary(
  library: LibraryPaths,
  rows: Row[],
  add?: AddRow,
): HealthResult {
  const root = library.root;
  if (!root || !fs.statSync(root).isDirectory())
    throw Error("无法读取漫画根目录");
  const counts = new Map<string, number>();
  const buckets = new Map<string, HealthResult["items"]>();
  const ids = new Map<string, number>();
  const report = (
    kind: string,
    file: string,
    advice: string,
    before?: string,
    after?: string,
  ) => {
    const book = file.split("/")[0]!;
    add?.({
      book,
      kind,
      file,
      advice,
      before: before ?? null,
      after: after ?? null,
      comicId: ids.get(book) ?? null,
    });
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
  const indexedBooks = new Map<
    number,
    { book: string; cover: string | null; chapters: Map<number, Row> }
  >();
  for (const row of rows) {
    if (!row.id || (row.source && !library.owns(row.source))) continue;
    const book = (
      library.resolve(row.cover ?? null) ?? library.resolve(row.path)
    )?.relative.split("/")[0];
    if (!book) continue;
    ids.set(book, row.id);
    const info = indexedBooks.get(row.id) ?? {
      book,
      cover: row.cover ?? null,
      chapters: new Map<number, Row>(),
    };
    if (!info.chapters.has(row.chapter)) info.chapters.set(row.chapter, row);
    indexedBooks.set(row.id, info);
  }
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
    const neighbors = new Map<number, string>();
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
            report("疑似重复", file, "对照同名目录 " + first, first, file);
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
      if (match) {
        numbers.push(Number(match[1]));
        neighbors.set(Number(match[1]), entry.name);
      }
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
          neighbors.get(numbers[i - 1]!),
          neighbors.get(numbers[i]!),
        );
  }
  visit("", 0);
  const present = new Set([...books.values()].map(key));
  for (const { book, chapters, cover } of indexedBooks.values()) {
    if (
      !unknown.has("") &&
      !unknown.has(key(book)) &&
      !present.has(key(book)) &&
      !fs.existsSync(path.join(root, book))
    )
      report("缺失漫画", book, "检查挂载和手动改名，再核对同步差异");
    const sorted = [...chapters.values()].sort((a, b) =>
      compareChapterTitle(a.name, b.name),
    );
    if (sorted.some((ch, index) => ch.sort !== index))
      report("章节排序", book, "预览修复前后顺序");
    const first = sorted[0]?.path;
    if (first && first !== cover)
      report(
        "封面异常",
        book,
        "核对首章第一张图片",
        library.resolve(cover)?.relative ?? "未关联",
        library.resolve(first)?.relative,
      );
  }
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

export async function libraryHealth(add?: AddRow) {
  return withImportLock("read", (sqlite) => {
    const rows = prepareRows<[], Row>(
      sqlite,
      "SELECT c.id, ch.sort_order AS sort, c.title, c.cover_path AS cover, c.source_root AS source, ch.id AS chapter, ch.title AS name, i.path FROM comics c JOIN chapters ch ON ch.comic_id=c.id LEFT JOIN image_paths i ON i.chapter_id=ch.id WHERE c.deleted_at IS NULL ORDER BY ch.id,i.page_number,i.id",
    ).all();
    return auditLibrary(config.library, rows, add);
  });
}
