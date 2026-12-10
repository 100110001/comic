import type {
  Comic,
  ComicChapter,
  ComicDetail,
  RecentComic,
  FavoriteAuthor,
  Legacy,
} from "../contracts/catalog";

type Row = Record<string, unknown>;
const nullableText = (value: unknown) => (value == null ? null : String(value));
const date = (value: unknown) =>
  value instanceof Date ? value.toISOString() : nullableText(value);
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
      id: Number(row.id),
      title: String(row.title),
      author: nullableText(row.author),
      coverPath: nullableText(row.cover_path),
      createdAt: date(row.created_at),
      chapterCount: Number(row.chapter_count),
      imageCount: Number(row.image_count),
      favorited: row.favorited === true || Number(row.favorited) === 1,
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
  const chapters = (row.chapters as Row[]).map((chapter): ComicChapter =>
    legacy(
      {
        id: Number(chapter.id),
        title: String(chapter.title),
        sortOrder: Number(chapter.sort_order),
      },
      { sort_order: "sortOrder" },
    ),
  );
  const progress = row.progress as {
    chapterId: number;
    pageNumber: number;
  } | null;
  return {
    ...comicResponse(row),
    authorFavorited: row.authorFavorited === true,
    chapters,
    progress: progress
      ? {
          chapterId: Number(progress.chapterId),
          pageNumber: Number(progress.pageNumber),
        }
      : null,
  };
}
export function recentComicResponse(row: Row): RecentComic {
  return legacy(
    {
      id: Number(row.id),
      title: String(row.title),
      author: nullableText(row.author),
      coverPath: nullableText(row.cover_path),
      chapterId: Number(row.chapter_id),
      chapterTitle: String(row.chapter_title),
      pageNumber: Number(row.page_number),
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
      author: String(row.author),
      comicCount: Number(row.comic_count),
      createdAt: date(row.created_at),
    },
    { comic_count: "comicCount", created_at: "createdAt" },
  );
}
