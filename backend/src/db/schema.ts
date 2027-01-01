import { sql } from "drizzle-orm";
import {
  sqliteTable,
  sqliteView,
  integer,
  text,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/sqlite-core";

const id = () => integer("id").primaryKey({ autoIncrement: true });
const time = (name: string) =>
  text(name)
    .notNull()
    .default(sql`(datetime('now','localtime'))`);
const comicId = () =>
  integer("comic_id")
    .notNull()
    .references(() => comics.id, { onDelete: "cascade" });
const chapterId = () =>
  integer("chapter_id")
    .notNull()
    .references(() => chapters.id, { onDelete: "cascade" });

export const comics = sqliteTable(
  "comics",
  {
    id: id(),
    title: text("title").notNull(),
    author: text("author"),
    description: text("description"),
    cover_path: text("cover_path"),
    source_root: text("source_root"),
    deleted_at: text("deleted_at"),
    created_at: time("created_at"),
    updated_at: time("updated_at"),
  },
  (t) => [
    uniqueIndex("uq_comics_title_author").on(t.title, t.author),
    index("idx_visible_title")
      .on(t.title, t.id)
      .where(sql`${t.deleted_at} IS NULL`),
    index("idx_visible_recent")
      .on(t.created_at, t.id)
      .where(sql`${t.deleted_at} IS NULL`),
    index("idx_visible_author")
      .on(t.author)
      .where(sql`${t.deleted_at} IS NULL`),
  ],
);

export const chapters = sqliteTable(
  "chapters",
  {
    id: id(),
    comic_id: comicId(),
    title: text("title").notNull(),
    sort_order: integer("sort_order").notNull().default(0),
    image_dir: text("image_dir"),
    created_at: time("created_at"),
    updated_at: time("updated_at"),
  },
  (t) => [
    uniqueIndex("uq_chapters_comic_title").on(t.comic_id, t.title),
    index("idx_chapter_order").on(t.comic_id, t.sort_order),
    check("chapter_order_valid", sql`${t.sort_order} >= 0`),
  ],
);

export const images = sqliteTable(
  "images",
  {
    id: id(),
    chapter_id: chapterId(),
    filename: text("filename").notNull(),
    path: text("path").notNull(),
    page_number: integer("page_number").notNull().default(0),
    width: integer("width"),
    height: integer("height"),
    created_at: time("created_at"),
  },
  (t) => [
    uniqueIndex("uq_images_chapter_filename").on(t.chapter_id, t.filename),
    index("idx_chapter_page").on(t.chapter_id, t.page_number),
    check("image_page_valid", sql`${t.page_number} between 0 and 65535`),
    check("image_width_valid", sql`${t.width} between 1 and 65535`),
    check("image_height_valid", sql`${t.height} between 1 and 65535`),
  ],
);

// 存储层之外统一读取此视图。原样保留目录分隔符、大小写和文件名。
export const imagePaths = sqliteView("image_paths", {
  id: integer("id").notNull(),
  chapter_id: integer("chapter_id").notNull(),
  filename: text("filename").notNull(),
  path: text("path").notNull(),
  page_number: integer("page_number").notNull(),
  width: integer("width"),
  height: integer("height"),
  created_at: text("created_at").notNull(),
}).as(sql`SELECT i.id,i.chapter_id,i.filename,
  CASE WHEN i.path='' THEN c.image_dir || i.filename ELSE i.path END AS path,
  i.page_number,i.width,i.height,i.created_at
  FROM images i JOIN chapters c ON c.id=i.chapter_id`);

export const favorites = sqliteTable("favorites", {
  comic_id: comicId().primaryKey(),
  created_at: time("created_at"),
});
export const favoriteAuthors = sqliteTable(
  "favorite_authors",
  {
    id: id(),
    author: text("author").notNull().unique(),
    created_at: time("created_at"),
  },
  (t) => [check("author_length", sql`length(${t.author}) between 1 and 100`)],
);
export const readingProgress = sqliteTable(
  "reading_progress",
  {
    comic_id: comicId().primaryKey(),
    chapter_id: chapterId(),
    page_number: integer("page_number").notNull().default(0),
    // 保留已被清理的原图 ID，阅读器据此保护断点。新写入在事务内校验归属。
    image_id: integer("image_id"),
    revision: integer("revision").notNull().default(0),
    updated_at: time("updated_at"),
  },
  (t) => [
    index("idx_progress_time").on(t.updated_at, t.comic_id),
    check("progress_page_valid", sql`${t.page_number} between 0 and 65535`),
    check("progress_image_valid", sql`${t.image_id} between 1 and 4294967295`),
    check(
      "progress_revision_valid",
      sql`${t.revision} between 0 and 4294967295`,
    ),
  ],
);

export const libraryState = sqliteTable(
  "library_state",
  {
    id: integer("id").primaryKey(),
    identity: text("identity").notNull(),
    generation: integer("generation").notNull().default(0),
  },
  (t) => [check("single_library", sql`${t.id}=1`)],
);
