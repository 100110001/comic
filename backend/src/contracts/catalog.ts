// HTTP 出口统一驼峰字段。旧字段仅用于兼容已发布 Flutter，不另建一套模型。
export type Legacy<T, Names extends Record<string, keyof T>> = {
  /** @deprecated 新调用方使用对应驼峰字段。 */
  [K in keyof Names]: T[Names[K]];
};
export interface ComicSummary {
  id: number;
  title: string;
  author: string | null;
  coverPath: string | null;
  coverUrl: string | null;
}
export interface ComicFields extends ComicSummary {
  createdAt: string | null;
  chapterCount: number;
  latestChapterAt: string | null;
  imageCount: number;
  favorited: boolean;
}
export type Comic = ComicFields &
  Legacy<
    ComicFields,
    {
      cover_path: "coverPath";
      created_at: "createdAt";
      chapter_count: "chapterCount";
      image_count: "imageCount";
    }
  >;
export interface ComicChapterFields {
  id: number;
  title: string;
  sortOrder: number;
  imageCount: number;
  previewUrl: string | null;
}
export type ComicChapter = ComicChapterFields &
  Legacy<ComicChapterFields, { sort_order: "sortOrder" }>;
export interface ReadingPosition {
  imageId: number | null;
  chapterId: number;
  pageNumber: number;
}
export interface ComicDetail extends Comic {
  authorFavorited: boolean;
  progress: (ReadingPosition & { revision: number }) | null;
  chapters: ComicChapter[];
}
export interface RecentComicFields extends ComicSummary, ReadingPosition {
  chapterCount: number | null;
  imageCount: number | null;
  revision: number;
  chapterTitle: string;
  updatedAt: string | null;
}
export type RecentComic = RecentComicFields &
  Legacy<
    RecentComicFields,
    {
      cover_path: "coverPath";
      chapter_id: "chapterId";
      chapter_title: "chapterTitle";
      page_number: "pageNumber";
      updated_at: "updatedAt";
    }
  >;
export interface FavoriteAuthorFields {
  author: string;
  comicCount: number;
  createdAt: string | null;
}
export type FavoriteAuthor = FavoriteAuthorFields &
  Legacy<
    FavoriteAuthorFields,
    { comic_count: "comicCount"; created_at: "createdAt" }
  >;
export interface ChapterImage {
  id: number;
  filename: string;
  pageNumber: number;
  url: string;
  width: number | null;
  height: number | null;
}
export interface ComicIdentity {
  comicId: number;
}
export interface ProgressVersion extends ComicIdentity {
  position: ReadingPosition | null;
  revision: number;
}
export interface ProgressResult extends ComicIdentity, ReadingPosition {
  requestedPageNumber: number;
  revision: number;
}
export type FavoriteResult<Identity> = Identity & { favorited: boolean };
export type ComicFavoriteResult = FavoriteResult<ComicIdentity>;
export type AuthorFavoriteResult = FavoriteResult<{ author: string }>;
