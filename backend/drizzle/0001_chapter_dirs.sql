ALTER TABLE `chapters` ADD `image_dir` text;--> statement-breakpoint
CREATE VIEW `image_paths` AS SELECT i.id,i.chapter_id,i.filename,
  CASE WHEN i.path='' THEN c.image_dir || i.filename ELSE i.path END AS path,
  i.page_number,i.width,i.height,i.created_at
  FROM images i JOIN chapters c ON c.id=i.chapter_id;