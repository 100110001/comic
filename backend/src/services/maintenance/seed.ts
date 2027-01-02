import { syncDiff } from "./sync-diff.ts";
import { MissingConfirmationError } from "../../utils/missing-confirmation.ts";
import { prepareRows } from "../../db/sqlite.ts";
import type { DatabaseSync } from "node:sqlite";
import "../../load-env.ts";
import { setTimeout as wait } from "node:timers/promises";
import path from "node:path";
import { compactChapter } from "../../db/image-paths.ts";
import { MAX_IMAGE_ID } from "../../utils/image-input.ts";
import { LibraryPaths } from "../../utils/library-paths.ts";
import { notify, type Observer } from "./events.ts";
import type { Comic } from "./scan.ts";
import {
  databaseIdentity,
  withImportLock,
  writeBatch,
} from "../../utils/import-lock.ts";
import {
  comicFinder,
  readComicPresence,
  planComicPresence,
  matchScannedComicIds,
} from "../../utils/import-presence.ts";
import { enforceMissingGuard } from "../../utils/missing-guard.ts";
import {
  createMissingConfirmation,
  enforceMissingConfirmation,
} from "../../utils/missing-confirmation.ts";

const BATCH_SIZE = 200;
export class ImageIdExhaustedError extends Error {
  constructor() {
    super("图片 ID 已耗尽，当前批次已回滚，已提交的批次保留");
  }
}

type ImageRow = {
  id: number;
  filename: string;
  path: string;
  page_number: number;
  width: number | null;
  height: number | null;
};

export type ImportStep =
  | "connect"
  | "lock"
  | "scan"
  | "missing-check"
  | "import"
  | "mark-missing"
  | "database-complete"
  | "close";

export async function seed(comics: Comic[], root?: string) {
  checkScan(comics, root);
  await runImport(() => comics, root);
}

// 扫描必须延迟到获锁之后；只导出受保护的入口，不让调用者持有写连接。
export async function syncComics(
  scan: () => Comic[],
  root: string,
  afterImport: (comics: Comic[]) => Promise<void>,
  onProgress?: (step: ImportStep) => void,
  confirmation?: string,
  observer?: Observer,
  fingerprint?: string,
) {
  await runImport(
    scan,
    root,
    afterImport,
    onProgress,
    confirmation,
    observer,
    fingerprint,
  );
}

function checkScan(comics: Comic[], root?: string) {
  if (root !== undefined && comics.length === 0) {
    throw new Error(
      "扫描未发现漫画，停止同步以避免误标整库；请检查漫画库挂载和目录结构",
    );
  }
}

async function runImport(
  scan: () => Comic[],
  root?: string,
  afterImport?: (comics: Comic[]) => Promise<void>,
  onProgress?: (step: ImportStep) => void,
  confirmation?: string,
  observer?: Observer,
  fingerprint?: string,
) {
  // 进度观察不能改变导入行为或阻止连接收尾。
  const report = (step: ImportStep) => {
    try {
      onProgress?.(step);
    } catch {
      // 业务成功与否由导入决定，不由观察者决定。
    }
  };
  const sourceRoot = root === undefined ? undefined : path.resolve(root);
  const library =
    sourceRoot === undefined
      ? undefined
      : new LibraryPaths(
          sourceRoot,
          process.env.COMIC_LIBRARY_ID,
          process.env.COMIC_LEGACY_ROOT,
        );
  await withImportLock(
    "write",
    async (sqlite) => {
      report("scan");
      const comics = scan();
      checkScan(comics, root);
      library?.validateScan(comics);
      let visibleBeforeImport: number | undefined;
      if (sourceRoot !== undefined) report("missing-check");
      const existingIds = matchScannedComicIds(sqlite, comics);
      if (sourceRoot !== undefined) {
        const before = readComicPresence(sqlite);
        const initialPlan = planComicPresence(before, existingIds, library);
        visibleBeforeImport = initialPlan.visibleCount;
        enforceMissingGuard(initialPlan);
        if (fingerprint && library) {
          const ids = new Set(
            initialPlan.changes
              .filter((change) => !change.present)
              .map((change) => change.id),
          );
          if (
            syncDiff(sqlite, library, comics, ids).fingerprint !== fingerprint
          )
            throw new MissingConfirmationError();
        }
        enforceMissingConfirmation(
          confirmation,
          createMissingConfirmation(
            initialPlan,
            sourceRoot,
            databaseIdentity(sqlite),
          ),
        );
      } else if (
        existingIds.size &&
        readComicPresence(sqlite).some(
          (row) =>
            existingIds.has(row.id) &&
            (row.source_root || row.cover_path?.startsWith("library:")),
        )
      ) {
        throw new Error("已归属书库的漫画必须指定根目录后再导入");
      }

      report("import");
      const { scannedIds, newComicCount, newChapterCount, newImageCount } =
        await importBooks(sqlite, comics, library, observer);
      report("mark-missing");
      const plan = planComicPresence(
        readComicPresence(sqlite),
        scannedIds,
        library,
      );
      // 写入前固定分母，不允许本轮新增或恢复的漫画稀释保护比例。
      if (sourceRoot !== undefined && visibleBeforeImport !== undefined) {
        enforceMissingGuard(plan, visibleBeforeImport);
        enforceMissingConfirmation(
          confirmation,
          createMissingConfirmation(
            plan,
            sourceRoot,
            databaseIdentity(sqlite),
            visibleBeforeImport,
          ),
        );
      }
      const { changes, missing, unknownRoot } = plan;
      const missingCount = missing.length;
      for (const row of missing)
        notify(observer, {
          type: "missing",
          title: row.title,
          author: row.author,
        });
      for (const row of unknownRoot)
        notify(observer, { type: "unknown", title: row.title });
      if (library && changes.length) {
        const restore = sqlite.prepare(
          "UPDATE comics SET source_root=?,deleted_at=NULL,updated_at=datetime('now','localtime') WHERE id=?",
        );
        const hide = sqlite.prepare(
          "UPDATE comics SET source_root=?,deleted_at=datetime('now','localtime'),updated_at=datetime('now','localtime') WHERE id=? AND deleted_at IS NULL",
        );
        writeBatch(sqlite, () => {
          for (const item of changes)
            (item.present ? restore : hide).run(library.identity, item.id);
        });
      }

      report("database-complete");
      notify(observer, {
        type: "completed",
        newComicCount,
        newChapterCount,
        newImageCount,
        missingCount,
        marked: sourceRoot !== undefined,
      });
      await afterImport?.(comics);
      report("close");
    },
    report,
  );
}

// 由持有维护锁的选中导入调用。只检查本书归属，不对其他记录做缺失推断。
export async function indexSelectedBook(
  sqlite: DatabaseSync,
  comic: Comic,
  library: LibraryPaths,
) {
  library.validateScan([comic]);
  const existing = matchScannedComicIds(sqlite, [comic]);
  const rows = readComicPresence(sqlite).filter((row) => existing.has(row.id));
  planComicPresence(rows, existing, library);
  const { scannedIds } = await importBooks(sqlite, [comic], library);
  const id = [...scannedIds][0]!;
  if (
    !rows.length ||
    rows[0]!.deleted_at !== null ||
    rows[0]!.source_root !== library.identity
  ) {
    writeBatch(sqlite, () =>
      sqlite
        .prepare(
          "UPDATE comics SET source_root=?,deleted_at=NULL,updated_at=datetime('now','localtime') WHERE id=?",
        )
        .run(library.identity, id),
    );
  }
}

// 同步仅缓存当前章节的索引，避免把整部漫画的图片同时放进内存。
// 目录扫描和逐页比对都在写事务之外，每批提交后主服务可以继续写进度。
async function importBooks(
  sqlite: DatabaseSync,
  comics: Comic[],
  library?: LibraryPaths,
  observer?: Observer,
) {
  const store = (file: string) => library?.store(file) ?? file;
  const scannedIds = new Set<number>();
  const findBook = comicFinder(sqlite);
  const addBook = sqlite.prepare(
    "INSERT INTO comics(title,author,cover_path) VALUES(?,?,?)",
  );
  const updateCover = sqlite.prepare(
    "UPDATE comics SET cover_path=?,updated_at=datetime('now','localtime') WHERE id=?",
  );
  const findChapter = prepareRows<
    [number, string],
    { id: number; sort_order: number }
  >(sqlite, "SELECT id,sort_order FROM chapters WHERE comic_id=? AND title=?");
  const addChapter = sqlite.prepare(
    "INSERT INTO chapters(comic_id,title,sort_order) VALUES(?,?,?)",
  );
  const order = sqlite.prepare(
    "UPDATE chapters SET sort_order=?,updated_at=datetime('now','localtime') WHERE id=?",
  );
  const pages = prepareRows<[number], ImageRow>(
    sqlite,
    "SELECT id,filename,path,page_number,width,height FROM image_paths WHERE chapter_id=?",
  );
  const insertPage = sqlite.prepare(
    "INSERT INTO images(chapter_id,filename,path,page_number) VALUES(?,?,?,?)",
  );
  // 重排只写页码，保留目录折叠标记和其他进程刚刚回填的尺寸。
  const reorderPage = sqlite.prepare(
    "UPDATE images SET page_number=? WHERE id=?",
  );
  const replacePage = sqlite.prepare(
    "UPDATE images SET width=NULL,height=NULL,path=?,page_number=? WHERE id=?",
  );

  let newComicCount = 0;
  let newChapterCount = 0;
  let newImageCount = 0;
  let writes = 0;
  for (const [index, comic] of comics.entries()) {
    notify(observer, {
      type: "import",
      current: index + 1,
      total: comics.length,
      title: comic.title,
    });
    const originalCover = comic.chapters[0]?.images[0]?.path;
    const cover = originalCover ? store(originalCover) : null;
    const existing = findBook(comic.title, comic.author);
    let comicId: number;
    if (existing) {
      comicId = existing.id;
      if (cover != null && cover !== existing.cover_path) {
        writeBatch(sqlite, () => updateCover.run(cover, comicId));
        writes++;
      }
    } else {
      comicId = writeBatch(sqlite, () =>
        Number(addBook.run(comic.title, comic.author, cover).lastInsertRowid),
      );
      newComicCount++;
      writes++;
    }
    scannedIds.add(comicId);
    for (const [ci, chapter] of comic.chapters.entries()) {
      const current = findChapter.get(comicId, chapter.name);
      let chapterId: number;
      if (current) {
        chapterId = current.id;
        if (current.sort_order !== ci) {
          writeBatch(sqlite, () => order.run(ci, chapterId));
          writes++;
        }
      } else {
        chapterId = writeBatch(sqlite, () =>
          Number(addChapter.run(comicId, chapter.name, ci).lastInsertRowid),
        );
        newChapterCount++;
        writes++;
      }
      const previous = new Map(
        pages.all(chapterId).map((row) => [row.filename, row]),
      );
      const pending: Array<{
        id?: number;
        filename: string;
        path: string;
        page: number;
      }> = [];
      let pathsChanged = false;
      const flush = (last: boolean) => {
        writeBatch(sqlite, () => {
          for (const row of pending) {
            if (row.id === undefined) {
              const { lastInsertRowid } = insertPage.run(
                chapterId,
                row.filename,
                row.path,
                row.page,
              );
              // 在批次提交前检查实际分配值，越界时连同自增序列一起回滚。
              if (lastInsertRowid > MAX_IMAGE_ID)
                throw new ImageIdExhaustedError();
              pathsChanged = true;
            } else if (previous.get(row.filename)?.path === row.path) {
              reorderPage.run(row.page, row.id);
            } else {
              replacePage.run(row.path, row.page, row.id);
              pathsChanged = true;
            }
          }
          // 跨批次保留显式路径，最后一批再按章节归并，避免逐批重扫。
          if (last && pathsChanged) compactChapter(sqlite, chapterId);
        });
        pending.length = 0;
      };
      for (const [page, image] of chapter.images.entries()) {
        const stored = store(image.path);
        const old = previous.get(image.filename);
        image.width = old?.path === stored ? old.width : null;
        image.height = old?.path === stored ? old.height : null;
        if (old?.path === stored && old.page_number === page) continue;
        if (pending.length === BATCH_SIZE) {
          flush(false);
          await wait(2);
          writes = 0;
        }
        if (!old) newImageCount++;
        pending.push({
          id: old?.id,
          filename: image.filename,
          path: stored,
          page,
        });
      }
      if (pending.length) {
        flush(true);
        writes++;
      }
      if (writes >= 16) {
        await wait(2);
        writes = 0;
      }
    }
  }
  return { scannedIds, newComicCount, newChapterCount, newImageCount };
}
