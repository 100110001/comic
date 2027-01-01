import { transaction, prepareRows } from "./sqlite.ts";
import type { DatabaseSync } from "node:sqlite";

// 与最后一批图片在同一事务内调用。若仍有图片依赖旧目录，就不能重定向该目录。
export function compactChapter(sqlite: DatabaseSync, chapterId: number) {
  if (!sqlite.isTransaction) throw new Error("路径折叠需要写事务");
  const { image_dir, dependent } = sqlite
    .prepare(
      `SELECT image_dir, EXISTS(
 SELECT 1 FROM images WHERE chapter_id=chapters.id AND path='') AS dependent
 FROM chapters WHERE id=?`,
    )
    .get(chapterId) as { image_dir: string | null; dependent: number };
  let prefix = image_dir;
  if (!dependent) {
    const row = sqlite
      .prepare(
        `SELECT path,filename FROM images WHERE chapter_id=? ORDER BY id LIMIT 1`,
      )
      .get(chapterId) as { path: string; filename: string } | undefined;
    if (!row || !row.filename || !row.path.endsWith(row.filename)) return;
    prefix = row.path.slice(0, -row.filename.length);
    if (!/[\\/]$/.test(prefix)) return;
    if (prefix !== image_dir)
      sqlite
        .prepare("UPDATE chapters SET image_dir=? WHERE id=?")
        .run(prefix, chapterId);
  }
  if (!prefix) throw new Error("图片缺少章节目录");
  sqlite
    .prepare(
      "UPDATE images SET path='' WHERE chapter_id=? AND path=?||filename",
    )
    .run(chapterId, prefix);
}

export function compactLibrary(sqlite: DatabaseSync) {
  transaction(sqlite, () => {
    const chapters = prepareRows<[], { id: number }>(
      sqlite,
      "SELECT id FROM chapters",
    ).all();
    for (const { id } of chapters) compactChapter(sqlite, id);
  });
}
