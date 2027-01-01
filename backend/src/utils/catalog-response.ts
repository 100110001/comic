import { config } from "../config.ts";
import { imagePathUrl } from "./image-metadata.ts";
import type {
  Comic,
  ComicSummary,
  ComicChapter,
  ComicDetail,
  RecentComic,
  FavoriteAuthor,
  Legacy,
} from "../contracts/catalog.ts";

type Row = Record<string, unknown>;
import {
  responseInteger,
  responseText,
  responseNullableText as nullableText,
  responseBoolean,
  responseDate as date,
} from "./response-value.ts";
function comicSummary(row: Row): ComicSummary {
  const cover = config.library.resolve(nullableText(row.cover_path));
  return {
    id: responseInteger(row.id, 1),
    title: responseText(row.title),
    author: nullableText(row.author),
    // 老客户端按 /comic/ 截取，始终返回虚拟入口，不能暴露主机目录。
    coverPath: cover ? "/comic/" + cover.relative : null,
    coverUrl: cover ? imagePathUrl(cover.relative) : null,
  };
}
// 别名值从规范字段派生，避免两份字段更新后不一致。
function legacy<T extends object, M extends Record<string, keyof T>>(
  data: T,
  names: M,
): T & Legacy<T, M> {
  const aliases = Object.fromEntries(
    Object.entries(names).map(([old, key]) => [old, data[key]]),
  );
  return { ...data, ...aliases } as T & Legacy<T, M>;
}
export function comicResponse(row: Row): Comic {
  return legacy(
    {
      ...comicSummary(row),
      createdAt: date(row.created_at),
      chapterCount: responseInteger(row.chapter_count),
      latestChapterAt: date(row.latest_chapter_at),
      imageCount: responseInteger(row.image_count),
      favorited: responseBoolean(row.favorited),
    },
    {
      cover_path: "coverPath",
      created_at: "createdAt",
      chapter_count: "chapterCount",
      image_count: "imageCount",
    },
  );
}
export function comicDetailResponse(row: Row): ComicDetail {
  const chapters = (row.chapters as Row[]).map((chapter): ComicChapter => {
    const preview = config.library.resolve(nullableText(chapter.preview_path));
    return legacy(
      {
        id: responseInteger(chapter.id, 1),
        imageCount: responseInteger(chapter.image_count),
        previewUrl: preview ? imagePathUrl(preview.relative) : null,
        title: responseText(chapter.title),
        sortOrder: responseInteger(chapter.sort_order, Number.MIN_SAFE_INTEGER),
      },
      { sort_order: "sortOrder" },
    );
  });
  const progress = row.progress as {
    chapterId: number;
    pageNumber: number;
    imageId?: number;
    revision: number;
  } | null;
  return {
    ...comicResponse(row),
    authorFavorited: responseBoolean(row.authorFavorited),
    chapters,
    progress: progress
      ? {
          imageId:
            progress.imageId == null
              ? null
              : responseInteger(progress.imageId, 1),
          revision: responseInteger(progress.revision, 0, 4294967295),
          chapterId: responseInteger(progress.chapterId, 1),
          pageNumber: responseInteger(progress.pageNumber, 0, 65535),
        }
      : null,
  };
}
export function recentComicResponse(row: Row): RecentComic {
  return legacy(
    {
      ...comicSummary(row),
      chapterCount:
        row.chapter_count === undefined
          ? null
          : responseInteger(row.chapter_count),
      imageCount:
        row.image_count === undefined ? null : responseInteger(row.image_count),
      revision: responseInteger(row.revision, 0, 4294967295),
      chapterId: responseInteger(row.chapter_id, 1),
      chapterTitle: responseText(row.chapter_title),
      imageId: row.image_id == null ? null : responseInteger(row.image_id, 1),
      pageNumber: responseInteger(row.page_number, 0, 65535),
      updatedAt: date(row.updated_at),
    },
    {
      cover_path: "coverPath",
      chapter_id: "chapterId",
      chapter_title: "chapterTitle",
      page_number: "pageNumber",
      updated_at: "updatedAt",
    },
  );
}
export function favoriteAuthorResponse(row: Row): FavoriteAuthor {
  return legacy(
    {
      author: responseText(row.author),
      comicCount: responseInteger(row.comic_count),
      createdAt: date(row.created_at),
    },
    { comic_count: "comicCount", created_at: "createdAt" },
  );
}
