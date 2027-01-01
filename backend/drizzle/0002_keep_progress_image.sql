CREATE TABLE `__new_reading_progress` (
	`comic_id` integer PRIMARY KEY NOT NULL,
	`chapter_id` integer NOT NULL,
	`page_number` integer DEFAULT 0 NOT NULL,
	`image_id` integer,
	`revision` integer DEFAULT 0 NOT NULL,
	`updated_at` text DEFAULT (datetime('now','localtime')) NOT NULL,
	FOREIGN KEY (`comic_id`) REFERENCES `comics`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "progress_page_valid" CHECK("__new_reading_progress"."page_number" between 0 and 65535),
	CONSTRAINT "progress_image_valid" CHECK("__new_reading_progress"."image_id" between 1 and 4294967295),
	CONSTRAINT "progress_revision_valid" CHECK("__new_reading_progress"."revision" between 0 and 4294967295)
);
--> statement-breakpoint
INSERT INTO `__new_reading_progress`("comic_id", "chapter_id", "page_number", "image_id", "revision", "updated_at") SELECT "comic_id", "chapter_id", "page_number", "image_id", "revision", "updated_at" FROM `reading_progress`;--> statement-breakpoint
DROP TABLE `reading_progress`;--> statement-breakpoint
ALTER TABLE `__new_reading_progress` RENAME TO `reading_progress`;--> statement-breakpoint
CREATE INDEX `idx_progress_time` ON `reading_progress` (`updated_at`,`comic_id`);
