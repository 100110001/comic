import { sql, eq, and, isNull, asc, type SQL } from "drizzle-orm";
import { getStorage } from "../db/storage.ts";
import {
  comics,
  chapters,
  favoriteAuthors,
  readingProgress,
  favorites,
} from "../db/schema.ts";
import { responseInteger } from "../utils/response-value.ts";
import { invalidateApiCache } from "../db/cache.ts";
import type { ProgressVersion, ProgressResult } from "../contracts/catalog.ts";
import { ServiceError } from "./service-error.ts";

import { config } from "../config.ts";
import {
  openComicDirectory,
  resolveComicDirectory,
} from "./comic-directory.ts";

export async function openComicSourceDirectory(id: number) {
  const comic = visibleComic(id);
  if (!comic) return null;
  const directory = await resolveComicDirectory(
    config.comicRoot,
    config.library.resolve(comic.cover_path)?.file ?? null,
  );
  await openComicDirectory(directory);
  return { comicId: id };
}

function visibleComic(id: number) {
  return getStorage()
    .db.select()
    .from(comics)
    .where(and(eq(comics.id, id), isNull(comics.deleted_at)))
    .get();
}

type Summary = {
  id: number;
  title: string;
  author: string | null;
  cover_path: string | null;
  created_at: string;
  favorited: number;
  chapter_count: number;
  image_count: number;
  latest_chapter_at: string | null;
};
// 先限定可见漫画页，再沿章节、图片索引统计本页各书。子查询保留无章节漫画。
export function comicPage(filter: SQL, order: SQL, limit: SQL = sql``) {
  return getStorage().db.all<Summary>(sql`WITH page AS MATERIALIZED (
  SELECT c.id,c.title,c.author,c.cover_path,c.created_at,
    f.comic_id IS NOT NULL AS favorited, row_number() OVER (ORDER BY ${order}) AS position
  FROM comics c LEFT JOIN favorites f ON f.comic_id=c.id
  WHERE c.deleted_at IS NULL AND (${filter}) ORDER BY position ${limit}
 )
 SELECT p.*,
  (SELECT count(*) FROM chapters WHERE comic_id=p.id) chapter_count,
  (SELECT max(created_at) FROM chapters WHERE comic_id=p.id) latest_chapter_at,
  (SELECT count(*) FROM chapters ch JOIN images i ON i.chapter_id=ch.id WHERE ch.comic_id=p.id) image_count
 FROM page p ORDER BY p.position`);
}

export async function getComicDetail(id: number) {
  const { db } = getStorage();
  const [comic] = comicPage(sql`c.id=${id}`, sql`c.id`);
  if (!comic) return null;
  const progress = db
    .select()
    .from(readingProgress)
    .where(eq(readingProgress.comic_id, id))
    .get();
  const authorFav =
    comic.author != null &&
    db
      .select({ id: favoriteAuthors.id })
      .from(favoriteAuthors)
      .where(eq(favoriteAuthors.author, comic.author))
      .get();
  return {
    ...comic,
    authorFavorited: !!authorFav,
    chapters: db
      .select({
        id: chapters.id,
        title: chapters.title,
        sort_order: chapters.sort_order,
        image_count: sql<number>`(SELECT COUNT(*) FROM images i WHERE i.chapter_id = chapters.id)`,
        preview_path: sql<
          string | null
        >`(SELECT p.path FROM image_paths p WHERE p.chapter_id = chapters.id ORDER BY p.page_number, p.id LIMIT 1)`,
      })
      .from(chapters)
      .where(eq(chapters.comic_id, id))
      .orderBy(asc(chapters.sort_order), asc(chapters.id))
      .all(),
    progress: progress
      ? {
          chapterId: progress.chapter_id,
          pageNumber: progress.page_number,
          imageId: progress.image_id,
          revision: progress.revision,
        }
      : null,
  };
}

export interface ComicListOptions {
  pageOffset: number;
  pageSize: number;
  keyword: string;
  random: boolean;
  recent: boolean;
  updated?: boolean;
  author?: string;
  seed?: number;
}

export async function getRandomComics(size: number) {
  return comicPage(sql`1`, sql`random()`, sql`LIMIT ${size}`);
}

export async function getComics({
  pageOffset,
  pageSize,
  keyword,
  random,
  recent,
  updated,
  author,
  seed,
}: ComicListOptions) {
  const filters = [sql`1`];
  if (keyword) {
    const pattern = "%" + keyword + "%";
    filters.push(sql`(c.title LIKE ${pattern} OR c.author LIKE ${pattern})`);
  }
  if (author) filters.push(sql`c.author=${author}`);
  const filter = sql.join(filters, sql` AND `);
  const { db } = getStorage();
  const total = db.get<{ n: number }>(
    sql`SELECT count(*) n FROM comics c WHERE c.deleted_at IS NULL AND ${filter}`,
  )!.n;
  const order = random
    ? seed === undefined
      ? sql`random()`
      : sql`comic_rank(c.id,${seed}), c.id`
    : updated
      ? sql`(SELECT MAX(created_at) FROM chapters WHERE comic_id=c.id) DESC, c.id DESC`
      : recent
        ? sql`c.created_at DESC, c.id DESC`
        : sql`c.title,c.id`;
  const offset = (pageOffset - 1) * pageSize;
  return {
    rows:
      offset >= total
        ? []
        : comicPage(filter, order, sql`LIMIT ${pageSize} OFFSET ${offset}`),
    total,
  };
}

export async function getComicProgressVersion(
  id: number,
): Promise<ProgressVersion> {
  if (!visibleComic(id)) throw new ServiceError("not_found", "Comic not found");
  const progress = getStorage()
    .db.select()
    .from(readingProgress)
    .where(eq(readingProgress.comic_id, id))
    .get();
  return {
    comicId: id,
    position: progress
      ? {
          chapterId: responseInteger(progress.chapter_id, 1),
          pageNumber: responseInteger(progress.page_number, 0, 65535),
          imageId:
            progress.image_id == null
              ? null
              : responseInteger(progress.image_id, 1),
        }
      : null,
    revision: progress ? responseInteger(progress.revision, 0, 4294967295) : 0,
  };
}

export async function updateComicProgress(
  id: number,
  chapterId: number,
  pageNumber: number,
  expectedRevision?: number,
  imageId?: number,
): Promise<ProgressResult> {
  const requestedPageNumber = pageNumber;
  const { db } = getStorage();
  const revision = db.transaction(
    (trx) => {
      const comic = trx
        .select({ id: comics.id })
        .from(comics)
        .where(and(eq(comics.id, id), isNull(comics.deleted_at)))
        .get();
      if (!comic) throw new ServiceError("not_found", "Comic not found");
      const chapter = trx
        .select({ id: chapters.id })
        .from(chapters)
        .where(and(eq(chapters.id, chapterId), eq(chapters.comic_id, id)))
        .get();
      if (!chapter) throw new ServiceError("not_found", "Chapter not found");
      if (imageId !== undefined) {
        // 与章节数组的 (page_number, id) 顺序一致，即使分批补页时页码暂时重复。
        const image = trx.get<{ page_number: number }>(sql`
          SELECT (SELECT count(*) FROM images AS preceding
                  WHERE preceding.chapter_id = target.chapter_id
                    AND (preceding.page_number, preceding.id) < (target.page_number, target.id)
                 ) AS page_number
          FROM images AS target
          WHERE target.id = ${imageId} AND target.chapter_id = ${chapterId}`);
        if (!image) throw new ServiceError("not_found", "图片不属于目标章节");
        pageNumber = responseInteger(image.page_number, 0, 65535);
      }
      const progress = trx
        .select({ revision: readingProgress.revision })
        .from(readingProgress)
        .where(eq(readingProgress.comic_id, id))
        .get();
      const current = progress
        ? responseInteger(progress.revision, 0, 4294967295)
        : 0;
      if (expectedRevision !== undefined && expectedRevision !== current) {
        throw new ServiceError(
          "conflict",
          "阅读进度版本已变化，请重新核对当前位置",
        );
      }
      if (current >= 4294967295) {
        throw new ServiceError("conflict", "阅读进度版本已达上限，停止写入");
      }
      const next = current + 1;
      const values = {
        chapter_id: chapterId,
        page_number: pageNumber,
        image_id: imageId ?? null,
        revision: next,
      };
      trx
        .insert(readingProgress)
        .values({ comic_id: id, ...values })
        .onConflictDoUpdate({
          target: readingProgress.comic_id,
          set: { ...values, updated_at: sql`datetime('now','localtime')` },
        })
        .run();
      return next;
    },
    { behavior: "immediate" },
  );
  // 版本核对和写入已提交；拒绝或事务回滚不会进入缓存失效。
  await invalidateApiCache(["recent", `detail:${id}`]);
  return {
    comicId: id,
    chapterId,
    pageNumber,
    imageId: imageId ?? null,
    requestedPageNumber,
    revision: responseInteger(revision, 0, 4294967295),
  };
}

async function setFavorite(id: number, favorited: boolean) {
  const { db } = getStorage();
  db.transaction(
    (trx) => {
      if (!visibleComic(id))
        throw new ServiceError("not_found", "Comic not found");
      if (favorited)
        trx
          .insert(favorites)
          .values({ comic_id: id })
          .onConflictDoNothing()
          .run();
      else trx.delete(favorites).where(eq(favorites.comic_id, id)).run();
    },
    { behavior: "immediate" },
  );
  await invalidateApiCache(["catalog", "favorites", `detail:${id}`]);
  return { comicId: id, favorited };
}
export const favoriteComic = (id: number) => setFavorite(id, true);
export const unfavoriteComic = (id: number) => setFavorite(id, false);
