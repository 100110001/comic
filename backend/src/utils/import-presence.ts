import type mysql from "mysql2/promise";
import path from "node:path";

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

export function planComicPresence(
  rows: ComicPresenceRow[],
  scannedIds: Set<number>,
  root?: string,
) {
  const sourceRoot = root === undefined ? undefined : path.resolve(root);
  const changes: Array<{ id: number; present: boolean }> = [];
  const missing: ComicPresenceRow[] = [];
  const unknownRoot: ComicPresenceRow[] = [];
  for (const row of rows) {
    const present = scannedIds.has(row.id);
    const belongs =
      sourceRoot !== undefined &&
      (row.source_root != null
        ? path.relative(sourceRoot, path.resolve(row.source_root)) === ""
        : typeof row.cover_path === "string" &&
          insideRoot(sourceRoot, row.cover_path));
    if (present && sourceRoot !== undefined) {
      if (
        row.deleted_at != null ||
        row.source_root == null ||
        path.relative(sourceRoot, path.resolve(row.source_root)) !== ""
      )
        changes.push({ id: row.id, present: true });
    } else if (!present && (belongs || sourceRoot === undefined)) {
      missing.push(row);
      if (belongs && row.deleted_at == null)
        changes.push({ id: row.id, present: false });
    } else if (
      !present &&
      sourceRoot !== undefined &&
      row.source_root == null
    ) {
      unknownRoot.push(row);
    }
  }
  return { changes, missing, unknownRoot };
}

function insideRoot(root: string, file: string) {
  const relative = path.relative(root, path.resolve(file));
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}
