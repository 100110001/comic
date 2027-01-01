CREATE TABLE `chapters` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`comic_id` integer NOT NULL,
	`title` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now','localtime')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now','localtime')) NOT NULL,
	FOREIGN KEY (`comic_id`) REFERENCES `comics`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chapter_order_valid" CHECK("chapters"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_chapters_comic_title` ON `chapters` (`comic_id`,`title`);--> statement-breakpoint
CREATE INDEX `idx_chapter_order` ON `chapters` (`comic_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `comics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`author` text,
	`description` text,
	`cover_path` text,
	`source_root` text,
	`deleted_at` text,
	`created_at` text DEFAULT (datetime('now','localtime')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now','localtime')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_comics_title_author` ON `comics` (`title`,`author`);--> statement-breakpoint
CREATE INDEX `idx_visible_title` ON `comics` (`title`,`id`) WHERE "comics"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `idx_visible_recent` ON `comics` (`created_at`,`id`) WHERE "comics"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `idx_visible_author` ON `comics` (`author`) WHERE "comics"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `favorite_authors` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`author` text NOT NULL,
	`created_at` text DEFAULT (datetime('now','localtime')) NOT NULL,
	CONSTRAINT "author_length" CHECK(length("favorite_authors"."author") between 1 and 100)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `favorite_authors_author_unique` ON `favorite_authors` (`author`);--> statement-breakpoint
CREATE TABLE `favorites` (
	`comic_id` integer PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT (datetime('now','localtime')) NOT NULL,
	FOREIGN KEY (`comic_id`) REFERENCES `comics`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `images` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`chapter_id` integer NOT NULL,
	`filename` text NOT NULL,
	`path` text NOT NULL,
	`page_number` integer DEFAULT 0 NOT NULL,
	`width` integer,
	`height` integer,
	`created_at` text DEFAULT (datetime('now','localtime')) NOT NULL,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "image_page_valid" CHECK("images"."page_number" between 0 and 65535),
	CONSTRAINT "image_width_valid" CHECK("images"."width" between 1 and 65535),
	CONSTRAINT "image_height_valid" CHECK("images"."height" between 1 and 65535)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_images_chapter_filename` ON `images` (`chapter_id`,`filename`);--> statement-breakpoint
CREATE INDEX `idx_chapter_page` ON `images` (`chapter_id`,`page_number`);--> statement-breakpoint
CREATE TABLE `library_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`identity` text NOT NULL,
	`generation` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "single_library" CHECK("library_state"."id"=1)
);
--> statement-breakpoint
CREATE TABLE `reading_progress` (
	`comic_id` integer PRIMARY KEY NOT NULL,
	`chapter_id` integer NOT NULL,
	`page_number` integer DEFAULT 0 NOT NULL,
	`image_id` integer,
	`revision` integer DEFAULT 0 NOT NULL,
	`updated_at` text DEFAULT (datetime('now','localtime')) NOT NULL,
	FOREIGN KEY (`comic_id`) REFERENCES `comics`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`image_id`) REFERENCES `images`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "progress_page_valid" CHECK("reading_progress"."page_number" between 0 and 65535),
	CONSTRAINT "progress_revision_valid" CHECK("reading_progress"."revision" between 0 and 4294967295)
);
--> statement-breakpoint
CREATE INDEX `idx_progress_time` ON `reading_progress` (`updated_at`,`comic_id`);