import { prepareRows } from "../../db/sqlite.ts";
import "../../load-env.ts";
import { compareChapterTitle } from "../../utils/chapterSort.ts";
import { clearCache } from "./clear-cache.ts";
import { withImportLock, writeBatch } from "../../utils/import-lock.ts";

export async function fixChapterOrder(
  onStage?: (stage: "connect" | "lock" | "repair" | "cache" | "close") => void,
) {
  const stage = (value: "connect" | "lock" | "repair" | "cache" | "close") => {
    try {
      onStage?.(value);
    } catch {
      /* 观察故障不能改变维护。 */
    }
  };
  const result = {
    chaptersFixed: 0,
    comicsFixed: 0,
    cache: "skipped" as "cleared" | "skipped",
  };
  await withImportLock(
    "write",
    async (sqlite) => {
      stage("repair");
      const comics = prepareRows<[], { id: number; cover_path: string | null }>(
        sqlite,
        "SELECT id,cover_path FROM comics",
      ).all();
      const chapters = prepareRows<
        [number],
        { id: number; title: string; sort_order: number }
      >(
        sqlite,
        "SELECT id,title,sort_order FROM chapters WHERE comic_id=? ORDER BY id",
      );
      const firstPage = prepareRows<[number], { path: string }>(
        sqlite,
        "SELECT path FROM image_paths WHERE chapter_id=? ORDER BY page_number,id LIMIT 1",
      );
      const reorder = sqlite.prepare(
        "UPDATE chapters SET sort_order=?,updated_at=datetime('now','localtime') WHERE id=?",
      );
      const updateCover = sqlite.prepare(
        "UPDATE comics SET cover_path=?,updated_at=datetime('now','localtime') WHERE id=?",
      );
      for (const comic of comics) {
        const sorted = chapters
          .all(comic.id)
          .sort((a, b) => compareChapterTitle(a.title, b.title));
        if (!sorted.length) continue;
        const changed = sorted
          .map((chapter, index) => ({ ...chapter, index }))
          .filter((ch) => ch.index !== ch.sort_order);
        const image = firstPage.get(sorted[0]!.id);
        const cover =
          image && image.path !== comic.cover_path ? image.path : null;
        if (!changed.length && cover === null) continue;
        // 每本书独立提交，出错不影响之前已完成的修复。
        writeBatch(sqlite, () => {
          for (const ch of changed) reorder.run(ch.index, ch.id);
          if (cover !== null) updateCover.run(cover, comic.id);
        });
        result.chaptersFixed += changed.length;
        if (cover !== null) result.comicsFixed++;
      }

      stage("cache");
      result.cache = await clearCache(true);
      stage("close");
    },
    stage,
  );
  return result;
}
