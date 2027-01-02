import { createHash } from "node:crypto";
import { databaseIdentity } from "../../utils/import-lock.ts";
import { config } from "../../config.ts";
import type { AddRow } from "./report.ts";
import type { Review } from "../../contracts/review.ts";
import { prepareRows } from "../../db/sqlite.ts";
import "../../load-env.ts";
import { compareChapterTitle } from "../../utils/chapterSort.ts";
import { clearCache } from "./clear-cache.ts";
import { withImportLock, writeBatch } from "../../utils/import-lock.ts";

export async function fixChapterOrder(
  onStage?: (stage: "connect" | "lock" | "repair" | "cache" | "close") => void,
  review?: { ids: number[]; stamp?: string; add?: AddRow },
) {
  const stage = (value: "connect" | "lock" | "repair" | "cache" | "close") => {
    try {
      onStage?.(value);
    } catch {
      /* 观察故障不能改变维护。 */
    }
  };
  const result = {
    stamp: null as string | null,
    items: [] as Review["items"],
    chaptersFixed: 0,
    comicsFixed: 0,
    cache: "skipped" as "cleared" | "skipped",
  };
  await withImportLock(
    review && !review.stamp ? "read" : "write",
    async (sqlite) => {
      stage("repair");
      const comics = prepareRows<
        [],
        { id: number; title: string; cover_path: string | null }
      >(sqlite, "SELECT id,title,cover_path FROM comics ORDER BY id").all();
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
      const digest = createHash("sha256").update(databaseIdentity(sqlite));
      const todo: Array<() => void> = [];
      const selected = review
        ? comics.filter((c) => review.ids.includes(c.id))
        : comics;
      if (review && selected.length !== review.ids.length)
        throw Error("漫画不存在");
      for (const comic of selected) {
        const sorted = chapters
          .all(comic.id)
          .sort((a, b) => compareChapterTitle(a.title, b.title));
        if (!sorted.length) {
          if (review)
            result.items.push({
              id: comic.id,
              ok: true,
              message: "无章节，未改动",
            });
          continue;
        }
        const changed = sorted
          .map((chapter, index) => ({ ...chapter, index }))
          .filter((ch) => ch.index !== ch.sort_order);
        const image = firstPage.get(sorted[0]!.id);
        const cover =
          image && image.path !== comic.cover_path ? image.path : null;
        digest.update(JSON.stringify([comic, sorted, image]));
        if (!changed.length && cover === null) {
          if (review)
            result.items.push({ id: comic.id, ok: true, message: "无需修改" });
          continue;
        }
        if (review?.add) {
          const row = {
            book: comic.title,
            comicId: comic.id,
            advice: "仅更新数据库",
          };
          for (const ch of changed)
            review.add({
              ...row,
              kind: "章节排序",
              file: ch.title,
              before: String(ch.sort_order + 1),
              after: String(ch.index + 1),
            });
          if (cover)
            review.add({
              ...row,
              kind: "封面",
              file: sorted[0]!.title,
              before:
                config.library.resolve(comic.cover_path)?.relative ?? "无",
              after: config.library.resolve(cover)?.relative ?? "未关联",
            });
        }
        const apply = () => {
          try {
            // 每本书独立提交，出错不影响之前已完成的修复。
            writeBatch(sqlite, () => {
              for (const ch of changed) reorder.run(ch.index, ch.id);
              if (cover !== null) updateCover.run(cover, comic.id);
            });
            result.chaptersFixed += changed.length;
            if (cover !== null) result.comicsFixed++;
            if (review)
              result.items.push({
                id: comic.id,
                ok: true,
                message:
                  "修复 " + changed.length + " 章" + (cover ? "及封面" : ""),
              });
          } catch (error) {
            if (!review) throw error;
            result.items.push({
              id: comic.id,
              ok: false,
              message: "修复失败，请核对索引并重新预览",
            });
          }
        };
        if (review) todo.push(apply);
        else apply();
      }

      if (review) {
        const stamp = todo.length ? digest.digest("hex") : null;
        if (!review.stamp) {
          result.stamp = stamp;
          return;
        }
        if (review.stamp !== stamp) throw Error("修复预览已变化");
        for (const apply of todo) apply();
      }
      stage("cache");
      result.cache = await clearCache(true);
      stage("close");
    },
    stage,
  );
  return result;
}
