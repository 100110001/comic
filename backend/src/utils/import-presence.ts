import type mysql from "mysql2/promise";
import type { LibraryPaths } from "./library-paths";

export interface ComicPresenceRow extends mysql.RowDataPacket {
  id: number;
  title: string;
  author: string | null;
  cover_path: string | null;
  source_root: string | null;
  deleted_at: Date | string | null;
}

// 标题使用数据库的比较规则，作者保持现有 JS 匹配语义。
export async function findExistingComic(
  conn: mysql.Connection,
  title: string,
  author: string | null,
) {
  const [rows] = await conn.execute<mysql.RowDataPacket[]>(
    "SELECT id, cover_path, author FROM comics WHERE title = ?",
    [title],
  );
  return rows.find((row) => (row.author ?? null) === (author ?? null));
}

export async function readComicPresence(conn: mysql.Connection) {
  const [rows] = await conn.query<ComicPresenceRow[]>(
    "SELECT id, title, author, cover_path, source_root, deleted_at FROM comics",
  );
  return rows;
}

export async function matchScannedComicIds(
  conn: mysql.Connection,
  comics: Array<{ title: string; author: string | null }>,
) {
  const ids = new Set<number>();
  for (const comic of comics) {
    const existing = await findExistingComic(conn, comic.title, comic.author);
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
      const strict =
        library.identity !== library.root ||
        library.previous ||
        row.source_root?.startsWith("library:");
      const foreignOwner =
        !belongs && strict && (row.source_root || row.cover_path);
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
