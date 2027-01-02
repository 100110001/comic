import type { AddRow } from "./report.ts";
import { prepareRows } from "../../db/sqlite.ts";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { compactChapter } from "../../db/image-paths.ts";
import {
  databaseIdentity,
  withImportLock,
  writeBatch,
} from "../../utils/import-lock.ts";
import { clearCache } from "./clear-cache.ts";
import { config } from "../../config.ts";
import { LibraryPaths } from "../../utils/library-paths.ts";
import { readChapters } from "../../utils/comic-layout.ts";
import { parseFolderName } from "./scan.ts";

type Book = {
  id: number;
  title: string;
  author: string | null;
  source_root: string | null;
  cover_path: string;
  favorite: number;
  chapter_id: number | null;
  page_number: number | null;
  revision: number | null;
  deleted_at: string | null;
  image_id: number | null;
};
type Page = { id: number; path: string };
class RenameMismatch extends Error {}
const reject = (reason: string): never => {
  throw new RenameMismatch(reason);
};
export function renamePlan(
  library: LibraryPaths,
  book: Book,
  pages: Page[],
  folder: string,
  collision: boolean,
  siblings?: string[],
  identity?: string,
) {
  if (
    !library.root ||
    !folder ||
    folder.startsWith(".") ||
    /[\\/:\0]/.test(folder) ||
    folder !== folder.trim()
  )
    reject("需要直接子目录的名称");
  const next = parseFolderName(folder);
  const cover = library.resolve(book.cover_path);
  if (!cover || (book.source_root && !library.owns(book.source_root)))
    return reject("原书库归属不明");
  const old = cover.relative.split("/")[0]!;
  if (collision) reject("目标已入库，禁止覆盖或合并");
  if (
    !pages.length ||
    !next.title ||
    (next.title === book.title && next.author === book.author)
  )
    reject("无图片或仅换盘，无需改名");
  const root = library.root;
  const names = siblings ?? fs.readdirSync(root);
  if (names.includes(old) || !names.includes(folder))
    reject("原目录仍存在或目标目录不存在");
  if (
    names.filter((n) => {
      const parsed = parseFolderName(n);
      return parsed.title === next.title && parsed.author === next.author;
    }).length !== 1
  )
    reject("存在同名歧义");
  const files = new Set<string>();
  const target = path.join(root, folder);
  if (fs.lstatSync(target).isSymbolicLink()) reject("不支持链接目录");
  for (const chapter of readChapters(target)) {
    for (const filename of chapter.files)
      files.add(path.join(chapter.path, filename));
  }
  function move(stored: string) {
    const item = library.resolve(stored);
    if (!item?.relative.startsWith(old + "/"))
      return reject("存在其他目录的索引");
    const file = path.join(root, folder, item.relative.slice(old.length + 1));
    if (!files.has(file)) reject("原图片与目标不匹配");
    return file;
  }
  const newCover = library.store(move(book.cover_path));
  const updates = pages.map((p) => {
    const file = move(p.path);
    files.delete(file);
    const stat = fs.statSync(file);
    return {
      id: p.id,
      path: library.store(file),
      size: stat.size,
      mtime: stat.mtimeMs,
      ctime: stat.ctimeMs,
    };
  });
  if (files.size) reject("新目录存在额外图片");
  const confirmation = createHash("sha256")
    .update(
      JSON.stringify([
        "comic-rename-sqlite-v3",
        identity,
        library.identity,
        library.previous,
        root,
        book,
        pages,
        folder,
        newCover,
        updates,
      ]),
    )
    .digest("hex");
  return { next, newCover, updates, confirmation };
}
// 只列出相对图片路径集合完全一致的候选。仍须选定目录再单独预览。
export function renameCandidates(
  library: LibraryPaths,
  book: Book,
  pages: Page[],
  known: Set<string>,
) {
  if (!library.root) return reject("需要配置书库目录");
  const entries = fs.readdirSync(library.root, { withFileTypes: true });
  const names = entries.map((e) => e.name);
  const candidates: string[] = [];
  const issues: { folder: string; reason: string }[] = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith(".") || known.has(e.name))
      continue;
    try {
      renamePlan(library, book, pages, e.name, false, names);
      candidates.push(e.name);
    } catch (error) {
      const reason =
        error instanceof RenameMismatch ? error.message : "读取失败";
      issues.push({ folder: e.name, reason });
    }
  }
  return { candidates, ambiguous: candidates.length > 1, issues };
}

export async function renameComic(
  id: number,
  folder?: string,
  confirm?: string,
  review?: { add?: AddRow },
) {
  return withImportLock(confirm ? "write" : "read", async (sqlite) => {
    const readBook = prepareRows<[number], Book>(
      sqlite,
      "SELECT c.id,c.title,c.author,c.source_root,c.cover_path,c.deleted_at, f.comic_id AS favorite,r.chapter_id,r.page_number,r.image_id,r.revision FROM comics c LEFT JOIN favorites f ON f.comic_id=c.id LEFT JOIN reading_progress r ON r.comic_id=c.id WHERE c.id=?",
    );
    const readPages = prepareRows<[number], Page & { chapter_id: number }>(
      sqlite,
      "SELECT i.id,i.chapter_id,i.path FROM chapters ch JOIN image_paths i ON i.chapter_id=ch.id WHERE ch.comic_id=? ORDER BY i.id",
    );
    const book = readBook.get(id);
    if (!book) throw Error("没有对应漫画");
    const pages = readPages.all(id);
    const context = {
      id,
      from: book.title,
      author: book.author,
      favorite: !!book.favorite,
      chapterId: book.chapter_id,
      page: book.page_number,
      imageId: book.image_id,
      deletedAt: book.deleted_at,
      willRestore: book.deleted_at != null,
      notice:
        "仅核对相对文件名，无法证明内容相同。请在各设备的详情 → 书库管理 → 改名影响中核对本机记录。",
    };
    if (folder === undefined) {
      if (confirm && !review) throw Error("需要明确指定新目录");
      const others = prepareRows<[number], { cover_path: string | null }>(
        sqlite,
        "SELECT cover_path FROM comics WHERE id<>?",
      ).all(id);
      const known = new Set<string>();
      for (const row of others) {
        const name = config.library
          .resolve(row.cover_path)
          ?.relative.split("/")[0];
        if (name) known.add(name);
      }
      const options = renameCandidates(config.library, book, pages, known);
      if (review && options.candidates.length === 1)
        folder = options.candidates[0]!;
      else {
        if (confirm) throw Error("候选变化");
        return {
          kind: "candidates" as const,
          data: { ...context, ...options },
        };
      }
    }
    const target = parseFolderName(folder);
    const findCollision = sqlite.prepare(
      "SELECT id FROM comics WHERE title=? COLLATE NOCASE AND author IS ? AND id<>?",
    );
    const hasCollision = () =>
      !!findCollision.get(target.title, target.author, id);
    const identity = databaseIdentity(sqlite);
    // 目录遍历和逐页文件核对仅持维护锁，允许阅读器并发保存进度。
    const plan = renamePlan(
      config.library,
      book,
      pages,
      folder,
      hasCollision(),
      undefined,
      identity,
    );
    if (!confirm) {
      if (review?.add)
        for (const [index, page] of pages.entries()) {
          const before = config.library.resolve(page.path)!.relative,
            after = config.library.resolve(plan.updates[index]!.path)!.relative;
          review.add({
            book: book.title,
            kind: "改名关联",
            comicId: id,
            file: before.split("/").slice(2).join("/"),
            before,
            after,
            advice: "仅更改索引，图片 ID " + page.id + " 保持不变",
          });
        }
      return {
        kind: "preview" as const,
        data: {
          ...context,
          folder,
          to: plan.next,
          matched: pages.length,
          confirmation: plan.confirmation,
        },
      };
    }
    if (confirm !== plan.confirmation) throw Error("预览已变化");
    writeBatch(sqlite, () => {
      // 取得写锁后复核计划依赖的索引、收藏和断点，任何变化均需重新预览。
      if (
        databaseIdentity(sqlite) !== identity ||
        hasCollision() ||
        !isDeepStrictEqual(readBook.get(id), book) ||
        !isDeepStrictEqual(readPages.all(id), pages)
      )
        throw Error("预览已变化");
      sqlite
        .prepare(
          "UPDATE comics SET title=?,author=?,cover_path=?,source_root=?,deleted_at=NULL,updated_at=datetime('now','localtime') WHERE id=?",
        )
        .run(
          plan.next.title,
          plan.next.author,
          plan.newCover,
          config.library.identity,
          id,
        );
      const update = sqlite.prepare(
        "UPDATE images SET path=?,width=NULL,height=NULL WHERE id=?",
      );
      for (const page of plan.updates) update.run(page.path, page.id);
      for (const chapterId of new Set(pages.map((page) => page.chapter_id)))
        compactChapter(sqlite, chapterId);
    });
    return { kind: "applied" as const, cache: await clearCache(true) };
  });
}
