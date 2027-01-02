import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { ImportPreview } from "../contracts/comic-import.ts";
import { config } from "../config.ts";
import { parseFolderName, scanBook } from "./maintenance/scan.ts";
import { readEntries, ORIGINAL } from "../utils/comic-layout.ts";
import {
  comicFinder,
  planComicPresence,
  readComicPresence,
} from "../utils/import-presence.ts";
import { databaseIdentity } from "../utils/import-lock.ts";
import {
  check,
  checkName,
  digest,
  directory,
  ImportIssue,
  sourceChapters,
} from "./import-source.ts";

type Item = ImportPreview["items"][number];
export type PendingChapter = {
  name: string;
  files: { file: string; name: string; size: number; stat: string }[];
};

export function fileStamp(file: string) {
  const s = fs.lstatSync(file, { bigint: true });
  check(
    s.isFile() && !s.isSymbolicLink() && s.size > 0n,
    "图片为空、不是普通文件或仍在下载",
  );
  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join("/");
}
export function checksum(file: string) {
  const hash = createHash("sha256");
  const fd = fs.openSync(file, "r");
  try {
    const buffer = Buffer.allocUnsafe(256 * 1024);
    for (;;) {
      const bytes = fs.readSync(fd, buffer);
      if (!bytes) break;
      hash.update(buffer.subarray(0, bytes));
    }
    return hash.digest("hex");
  } finally {
    fs.closeSync(fd);
  }
}

export function bookKey(name: string) {
  const { author, title } = parseFolderName(name);
  return JSON.stringify([
    author,
    title.replace(/[A-Z]/g, (c) => c.toLowerCase()),
  ]);
}

export function inspectLibrary(sqlite: DatabaseSync) {
  const library = config.library;
  const location = fs.realpathSync(library.root);
  const books = readEntries(library.root)
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name);
  const rows = readComicPresence(sqlite);
  const find = comicFinder(sqlite);
  const identity = databaseIdentity(sqlite);
  const pages = sqlite.prepare(
    "SELECT c.title,c.sort_order,p.filename,p.page_number,p.path FROM chapters c LEFT JOIN image_paths p ON p.chapter_id=c.id WHERE c.comic_id=? ORDER BY c.id,p.id",
  );
  return function plan(dir: string, compareContents = true) {
    const name = path.basename(dir);
    const { title, author } = parseFolderName(name);
    const item: Item = {
      id: digest(dir),
      name,
      title,
      author,
      stamp: digest(null),
      status: "blocked",
      chapters: 0,
      added: 0,
      chapterNames: [],
      bytes: 0,
      copyBytes: 0,
      images: 0,
      normalize: false,
      reason: "",
    };
    const pending: PendingChapter[] = [];
    const dest = path.join(library.root, name);
    const exists = books.includes(name);
    try {
      checkName(name);
      check(title && name.toLowerCase() !== ORIGINAL, "请选择漫画目录");
      const { groups, normalize } = sourceChapters(dir);
      item.normalize = normalize;
      item.chapters = groups.length;
      item.images = groups.reduce((n, g) => n + g.files.length, 0);
      check(
        !books.some(
          (b) =>
            b !== name &&
            (b.toLowerCase() === name.toLowerCase() ||
              bookKey(b) === bookKey(name)),
        ),
        "书库有同名目录，请先核对改名关联",
      );
      check(exists || !fs.existsSync(dest), "目标名称已被占用");
      if (exists) directory(dest);
      const book = exists ? scanBook(dest) : null;
      check(!exists || book, "现有目录没有有效章节，请先检查书库");
      const found = find(title, author);
      const row = found && rows.find((r) => r.id === found.id);
      if (row) {
        planComicPresence([row], new Set([row.id]), library);
        check(
          library.resolve(row.cover_path)?.relative.split("/")[0] === name,
          "原索引目录不一致，请先核对改名关联",
        );
      }
      const index = row ? pages.all(row.id) : [];
      const disk = new Map<string, string>();
      const diskState: string[] = [];
      for (const [order, ch] of (book?.chapters ?? []).entries()) {
        for (const [i, img] of ch.images.entries()) {
          const stamp = fileStamp(img.path);
          diskState.push(JSON.stringify([img.path, stamp]));
          disk.set(
            JSON.stringify([ch.name, img.filename]),
            JSON.stringify([order, i, library.store(img.path)]),
          );
        }
      }
      const indexed =
        !!row &&
        !!book &&
        row.source_root === library.identity &&
        row.cover_path === library.store(book.chapters[0]!.images[0]!.path) &&
        disk.size === index.length &&
        index.every(
          (p) =>
            disk.get(JSON.stringify([p.title, p.filename])) ===
            JSON.stringify([p.sort_order, p.page_number, p.path]),
        );
      const sourceState: string[] = [];
      for (const group of groups) {
        const chapter = book?.chapters.find((ch) => ch.name === group.name);
        const target = path.join(dest, ORIGINAL, group.name);
        check(
          chapter || !fs.existsSync(target),
          "现有章节为空或名称大小写冲突",
        );
        check(
          !chapter || chapter.images.length === group.files.length,
          "同名章节页数不同，不自动合并",
        );
        const files = group.files.map((filename, i) => {
          checkName(filename);
          const file = path.join(group.folder, filename);
          const stat = fileStamp(file);
          const size = fs.statSync(file).size;
          item.bytes += size;
          sourceState.push(JSON.stringify([file, stat]));
          library.store(path.join(target, filename));
          if (chapter) {
            const old = chapter.images[i]!;
            check(
              old.filename === filename &&
                fs.statSync(old.path).size === size &&
                (!compareContents || checksum(old.path) === checksum(file)),
              "同名章节文件不同，不覆盖原件",
            );
          } else item.copyBytes += size;
          return { file, name: filename, size, stat };
        });
        if (!chapter) pending.push({ name: group.name, files });
      }
      // 旧索引若指向两边都没有的页面，局部导入无法修复，也不能默默把它当作恢复成功。
      const incoming = new Set(
        pending.flatMap((ch) =>
          ch.files.map((f) => JSON.stringify([ch.name, f.name])),
        ),
      );
      for (const p of index) {
        const key = JSON.stringify([p.title, p.filename]);
        check(
          p.filename === null || disk.has(key) || incoming.has(key),
          "旧索引有缺页，请先核对书库健康检查结果",
        );
      }
      item.added = pending.length;
      item.chapterNames = pending
        .slice(0, 6)
        .map((c) => (c.name.length > 70 ? c.name.slice(0, 69) + "…" : c.name));
      item.status =
        row?.deleted_at != null
          ? "restore"
          : !exists
            ? row
              ? "restore"
              : "new"
            : pending.length
              ? "append"
              : indexed
                ? "same"
                : "index";
      item.stamp = digest([
        identity,
        library.identity,
        library.root,
        location,
        library.previous,
        name,
        sourceState,
        diskState,
        row,
        index,
        item.status,
      ]);
    } catch (error) {
      item.reason =
        error instanceof ImportIssue
          ? error.message
          : "目录、文件或索引异常，请核对链接、权限和书库归属";
      item.status = "blocked";
    }
    return { item, pending, dest, exists, dir };
  };
}
export type ImportPlan = ReturnType<ReturnType<typeof inspectLibrary>>;
