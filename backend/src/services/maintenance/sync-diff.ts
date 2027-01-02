import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { lstatSync } from "node:fs";
import type { Comic } from "./scan.ts";
import type { AddRow } from "./report.ts";
import { comicFinder, readComicPresence } from "../../utils/import-presence.ts";
import type { LibraryPaths } from "../../utils/library-paths.ts";
import { prepareRows } from "../../db/sqlite.ts";

export function syncDiff(
  db: DatabaseSync,
  library: LibraryPaths,
  comics: Comic[],
  missingIds: Set<number>,
  add?: AddRow,
) {
  const hash = createHash("sha256");
  const put = (value: unknown) => hash.update(JSON.stringify(value) + "\n");
  const find = comicFinder(db);
  const existing = new Map(readComicPresence(db).map((b) => [b.id, b]));
  const impact = prepareRows<
    [number],
    {
      star: number;
      revision: number | null;
      page: number | null;
      chapter: number | null;
    }
  >(
    db,
    "SELECT EXISTS(SELECT 1 FROM favorites WHERE comic_id=c.id) star,p.revision,p.page_number page,p.chapter_id chapter FROM comics c LEFT JOIN reading_progress p ON p.comic_id=c.id WHERE c.id=?",
  );
  const chapters = prepareRows<
    [number],
    { id: number; title: string; sort_order: number }
  >(
    db,
    "SELECT id,title,sort_order FROM chapters WHERE comic_id=? ORDER BY id",
  );
  const images = prepareRows<
    [number],
    { id: number; path: string; filename: string; page_number: number }
  >(
    db,
    "SELECT id,path,filename,page_number FROM image_paths WHERE chapter_id=? ORDER BY id",
  );
  const relative = (stored: string | null) =>
    library.resolve(stored)?.relative ?? "未关联";
  const signatures = new Map<string, number[]>();
  const signature = (names: string[]) =>
    createHash("sha256").update(JSON.stringify(names.sort())).digest("hex");
  function info(id: number) {
    const r = impact.get(id)!;
    put(r);
    return (
      (r.star ? "已收藏" : "未收藏") +
      (r.chapter === null
        ? " · 无断点"
        : " · 断点章节 " + r.chapter + " 第 " + ((r.page ?? 0) + 1) + " 页") +
      "，保留原记录"
    );
  }
  for (const id of [...missingIds].sort((a, b) => a - b)) {
    const row = existing.get(id)!;
    put(row);
    const file = relative(row.cover_path),
      book = file === "未关联" ? row.title : file.split("/")[0]!;
    const names: string[] = [];
    for (const chapter of chapters.all(id)) {
      put(chapter);
      for (const img of images.all(chapter.id)) {
        put(img);
        names.push(chapter.title + "/" + img.filename);
      }
    }
    if (names.length) {
      const sig = signature(names);
      signatures.set(sig, [...(signatures.get(sig) ?? []), id]);
    }
    const advice = info(id);
    add?.({
      book,
      kind: "缺失漫画",
      comicId: id,
      file,
      advice,
      before: "可见",
      after: "隐藏，可恢复",
    });
  }
  let unchanged = 0;
  for (const comic of comics) {
    const found = find(comic.title, comic.author),
      id = found?.id ?? null,
      old = id ? existing.get(id) : undefined;
    put([comic.name, old ?? null]);
    let changed = false;
    const advice = id ? info(id) : "新建索引";
    const row = (
      kind: string,
      file: string,
      before: string | null,
      after: string | null,
      note = advice,
      comicId = id,
    ) => {
      changed = true;
      add?.({
        book: comic.name,
        kind,
        file,
        before,
        after,
        advice: note,
        comicId,
      });
    };
    if (!old) {
      row("新增漫画", comic.name, null, comic.title);
      if (signatures.size) {
        const sig = signature(
          comic.chapters.flatMap((c) =>
            c.images.map((img) => c.name + "/" + img.filename),
          ),
        );
        for (const match of signatures.get(sig) ?? [])
          row(
            "疑似改名",
            comic.name,
            existing.get(match)!.title,
            comic.title,
            "章节与文件名相符，不能证明内容相同。先核对改名关联，避免另建索引。",
            match,
          );
      }
    } else {
      if (old.deleted_at) row("恢复漫画", comic.name, "隐藏", "可见");
      const cover = library.store(comic.chapters[0]!.images[0]!.path);
      if (old.cover_path !== cover)
        row("索引变化", comic.name, relative(old.cover_path), relative(cover));
    }
    const previous = new Map(
      (id ? chapters.all(id) : []).map((ch) => [ch.title, ch]),
    );
    for (const [index, ch] of comic.chapters.entries()) {
      const prior = previous.get(ch.name);
      previous.delete(ch.name);
      put([ch.name, prior ?? null]);
      if (!prior) row("新增章节", ch.name, null, "第 " + (index + 1) + " 章");
      else if (prior.sort_order !== index)
        row(
          "索引变化",
          ch.name,
          "顺序 " + (prior.sort_order + 1),
          "顺序 " + (index + 1),
        );
      const pages = new Map(
        (prior ? images.all(prior.id) : []).map((img) => [img.filename, img]),
      );
      for (const [n, img] of ch.images.entries()) {
        const st = lstatSync(img.path, { bigint: true });
        if (!st.isFile()) throw Error("扫描期间文件已改变");
        const oldPage = pages.get(img.filename);
        pages.delete(img.filename);
        const file = ch.name + "/" + img.filename;
        put([
          file,
          String(st.dev),
          String(st.ino),
          String(st.size),
          String(st.mtimeNs),
          String(st.ctimeNs),
          oldPage ?? null,
        ]);
        if (!oldPage) row("新增图片", file, null, "第 " + (n + 1) + " 页");
        else if (
          oldPage.page_number !== n ||
          oldPage.path !== library.store(img.path)
        )
          row(
            "索引变化",
            file,
            relative(oldPage.path) + " · " + (oldPage.page_number + 1),
            relative(library.store(img.path)) + " · " + (n + 1),
          );
      }
      for (const page of pages.values()) {
        put(page);
        row(
          "异常目录",
          ch.name + "/" + page.filename,
          "已入库",
          "磁盘缺失",
          "不会移除旧索引，请核对原件",
        );
      }
    }
    for (const ch of previous.values()) {
      put(ch);
      row("异常目录", ch.title, "已入库", "未扫描到", "保留旧章节，请检查目录");
    }
    if (!changed) unchanged++;
  }
  return { fingerprint: hash.digest("hex"), unchanged };
}
