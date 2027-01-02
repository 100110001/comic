import { prepareRows } from "../db/sqlite.ts";
import type { DatabaseSync } from "node:sqlite";
import type { Comic } from "../services/maintenance/scan.ts";
import type { LibraryPaths } from "./library-paths.ts";

export interface ComicPresenceRow {
  id: number;
  title: string;
  author: string | null;
  cover_path: string | null;
  source_root: string | null;
  deleted_at: Date | string | null;
}

// 优先匹配标题原文。仅在无精确命中时兼容 ASCII 大小写差异。
export function comicFinder(sqlite: DatabaseSync) {
  const lookup = (collation: "BINARY" | "NOCASE") =>
    prepareRows<
      [string, string | null],
      Pick<ComicPresenceRow, "id" | "cover_path">
    >(
      sqlite,
      `SELECT id, cover_path FROM comics WHERE title = ? COLLATE ${collation} AND author IS ? LIMIT 2`,
    );
  const exact = lookup("BINARY");
  const folded = lookup("NOCASE");
  return (title: string, author: string | null) => {
    const matches = exact.all(title, author);
    const candidates = matches.length ? matches : folded.all(title, author);
    if (candidates.length > 1)
      throw new Error("同名漫画匹配存在歧义，请先核对标题、作者及原有索引");
    return candidates[0];
  };
}

export function readComicPresence(sqlite: DatabaseSync) {
  return prepareRows<[], ComicPresenceRow>(
    sqlite,
    "SELECT id, title, author, cover_path, source_root, deleted_at FROM comics",
  ).all();
}

export function matchScannedComicIds(sqlite: DatabaseSync, comics: Comic[]) {
  const ids = new Set<number>();
  const find = comicFinder(sqlite);
  const folders = new Map<number | string, string>();
  for (const comic of comics) {
    const existing = find(comic.title, comic.author);
    // 不同目录若会复用同一 ID，后者将覆盖前者。新书按 SQLite NOCASE 预判。
    const key =
      existing?.id ??
      JSON.stringify([
        comic.title.replace(/[A-Z]/g, (c) => c.toLowerCase()),
        comic.author,
      ]);
    if (folders.has(key) && folders.get(key) !== comic.path)
      throw new Error("多个目录匹配同一漫画，请先核对目录名和作者");
    folders.set(key, comic.path);
    const chapters = new Map<string, string>();
    for (const chapter of comic.chapters) {
      if (
        chapters.has(chapter.name) &&
        chapters.get(chapter.name) !== chapter.path
      )
        throw new Error("多个目录匹配同一章节，请先核对 original 下的章节名");
      chapters.set(chapter.name, chapter.path);
    }
    if (existing) ids.add(existing.id);
  }
  return ids;
}

export function planComicPresence(
  rows: ComicPresenceRow[],
  scannedIds: Set<number>,
  library?: LibraryPaths,
) {
  const changes: Array<{ id: number; present: boolean }> = [];
  const missing: ComicPresenceRow[] = [];
  const unknownRoot: ComicPresenceRow[] = [];
  let visibleCount = 0;
  for (const row of rows) {
    const present = scannedIds.has(row.id);
    const belongs =
      library !== undefined &&
      (row.source_root != null
        ? library.owns(row.source_root)
        : library.resolve(row.cover_path) !== null);
    // 不允许换错书库标识后把同名漫画和原来的收藏、断点一起归给另一库。
    if (library && present) {
      const foreignCover =
        row.cover_path?.startsWith("library:") &&
        !library.resolve(row.cover_path);
      const foreignOwner = !belongs && (row.source_root || row.cover_path);
      if (foreignCover || foreignOwner)
        throw new Error("匹配的漫画属于其他书库，请核对书库标识和旧根目录");
    }
    if (belongs && row.deleted_at == null) visibleCount++;
    if (present && library) {
      if (
        row.deleted_at != null ||
        row.source_root == null ||
        !library.isCurrent(row.source_root)
      )
        changes.push({ id: row.id, present: true });
    } else if (!present && (belongs || !library)) {
      missing.push(row);
      if (belongs && row.deleted_at == null)
        changes.push({ id: row.id, present: false });
    } else if (!present && library !== undefined && row.source_root == null) {
      unknownRoot.push(row);
    }
  }
  return { changes, missing, unknownRoot, visibleCount, library };
}
