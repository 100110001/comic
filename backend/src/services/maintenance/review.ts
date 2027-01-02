import type { RepairScope, Review } from "../../contracts/review.ts";
import { renameComic } from "./rename-comic.ts";
import { fixChapterOrder } from "./fix-chapter-order.ts";
import type { AddRow } from "./report.ts";

export async function review(
  scope: RepairScope,
  stamp?: string,
  add?: AddRow,
): Promise<Review> {
  const result: Review = {
    scope,
    stamp: null,
    items: [],
    note: "",
    cache: null,
  };
  if (scope.kind === "order") {
    const change = await fixChapterOrder(undefined, {
      ids: scope.ids,
      stamp,
      add,
    });
    result.cache = stamp ? change.cache : null;
    result.stamp = stamp ? null : change.stamp;
    result.items = change.items;
    result.note = stamp
      ? "按书提交，已提交的修复不会自动回滚"
      : change.stamp
        ? "请核对排序和封面，仅修改有差异的索引。"
        : "所选漫画无需修复";
    return result;
  }
  const r = await renameComic(scope.id, undefined, stamp, { add });
  if (r.kind === "candidates") {
    if (add) {
      const source = {
        book: r.data.from,
        comicId: r.data.id,
        before: null,
        after: null,
      };
      for (const file of r.data.candidates)
        add({
          ...source,
          file,
          kind: "候选目录",
          advice: "文件名匹配多个目录，请核对原件，排除歧义后重新预览。",
        });
      for (const issue of r.data.issues)
        add({
          ...source,
          file: issue.folder,
          kind: "无法匹配",
          advice: issue.reason,
        });
    }
    result.note = r.data.ambiguous
      ? "存在多个匹配目录，请先排除歧义。"
      : "未找到唯一匹配目录，请核对原目录、章节和图片文件名。";
  } else if (r.kind === "preview") {
    const d = r.data;
    result.stamp = d.confirmation;
    result.note = [
      d.from + " → " + d.to.title,
      "作者 " + (d.author ?? "无") + " → " + (d.to.author ?? "无"),
      d.matched + " 张图片",
      d.favorite ? "已收藏" : "未收藏",
      d.chapterId === null
        ? "无断点"
        : "断点章节 " + d.chapterId + " 第 " + ((d.page ?? 0) + 1) + " 页",
      d.willRestore ? "将恢复可见" : "保持可见",
      d.notice,
    ].join(" · ");
  } else {
    result.cache = r.cache;
    result.items = [
      { id: scope.id, ok: true, message: "已关联新目录，保留原 ID" },
    ];
    result.note = "关联完成，可重新检查书库";
  }
  return result;
}
