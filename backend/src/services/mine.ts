import { sql, eq, isNotNull, isNull, desc } from "drizzle-orm";
import { getStorage } from "../db/storage.ts";
import { comics, chapters, readingProgress as rp } from "../db/schema.ts";
import { comicPage } from "./comics.ts";
export async function getRecentComics() {
  const { db } = getStorage();
  const rows = db
    .select({
      id: comics.id,
      title: comics.title,
      author: comics.author,
      cover_path: comics.cover_path,
      chapter_id: rp.chapter_id,
      chapter_title: chapters.title,
      page_number: rp.page_number,
      image_id: rp.image_id,
      revision: rp.revision,
      updated_at: rp.updated_at,
    })
    .from(rp)
    .innerJoin(comics, eq(comics.id, rp.comic_id))
    .innerJoin(chapters, eq(chapters.id, rp.chapter_id))
    .where(isNull(comics.deleted_at))
    .orderBy(desc(rp.updated_at), desc(rp.comic_id))
    .all();
  // 客户端只展示最近十部。复用列表统计，避免逐书请求或遍历全部历史的图片。
  const ids = rows.slice(0, 10).map((row) => row.id);
  const summaries = ids.length ? comicPage(sql`c.id IN ${ids}`, sql`c.id`) : [];
  const counts = new Map(
    summaries.map(({ id, chapter_count, image_count }) => [
      id,
      { chapter_count, image_count },
    ]),
  );
  const deleted = db
    .select({ id: comics.id })
    .from(comics)
    .where(isNotNull(comics.deleted_at))
    .all();
  return {
    rows: rows.map((row) => ({ ...row, ...counts.get(row.id) })),
    deletedComicIds: deleted.map((r) => r.id),
  };
}
export async function getFavoriteComics() {
  return comicPage(
    sql`f.comic_id IS NOT NULL`,
    sql`f.created_at DESC,c.id DESC`,
  );
}
