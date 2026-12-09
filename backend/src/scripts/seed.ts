import mysql from "mysql2/promise";
import dotenv from "dotenv";
import { progress, done } from "../utils/progress";
import type { Comic } from "./scan";
import path from "node:path";
import { parsePort } from "../utils/config-input";
dotenv.config();

const BATCH_SIZE = 200;
const COMIC_QUERY_BATCH = 20;
type Value = string | number | null;
interface ImageRow extends mysql.RowDataPacket {
  id: number;
  chapter_id: number;
  filename: string;
  path: string;
  page_number: number;
  width: number | null;
  height: number | null;
}
interface ChangedRow {
  id: number;
  values: Value[];
}

export async function seed(comics: Comic[], root?: string) {
  checkScan(comics, root);
  await runImport(() => comics, root);
}

// 扫描必须延迟到获锁之后；只导出受保护的入口，不让调用者持有写连接。
export async function syncComics(
  scan: () => Comic[],
  root: string,
  afterImport: (comics: Comic[]) => Promise<void>,
) {
  await runImport(scan, root, afterImport);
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
) {
  const sourceRoot = root === undefined ? undefined : path.resolve(root);
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST ?? "localhost",
    port: parsePort(process.env.DB_PORT, "DB_PORT", 3306),
    user: process.env.DB_USER ?? "root",
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME ?? "comic",
    multipleStatements: true,
  });

  let connectionLost = false;
  const lost = () => {
    connectionLost = true;
  };
  conn.on("error", lost);
  conn.on("end", lost);
  const checkConnection = () => {
    if (connectionLost)
      throw new Error("导入连接已断开，停止本次同步；请重新运行");
  };
  let closeFailed = false;
  let closeError: unknown;
  try {
    // 同一服务的导入保守串行化，不按路径、用户名或客户端主机别名拆锁。
    // 锁与写入使用同一连接，断线后不重连；事务提交不会释放会话锁。
    const [locks] = await conn.query<mysql.RowDataPacket[]>(
      { sql: "SELECT GET_LOCK(?, 0) AS acquired", timeout: 5000 },
      ["comic:import:v1"],
    );
    if (locks[0]?.acquired !== 1) {
      throw new Error(
        locks[0]?.acquired === 0
          ? "已有漫画导入正在运行，本次同步已停止；请等待其结束后重试"
          : "无法取得漫画导入锁，本次同步已停止",
      );
    }
    checkConnection();
    const comics = scan();
    checkScan(comics, root);
    checkConnection();
    const scannedIds = new Set<number>();
    const total = comics.length;
    let newComicCount = 0;
    let newChapterCount = 0;
    let newImageCount = 0;

    for (let offset = 0; offset < comics.length; offset += COMIC_QUERY_BATCH) {
      const batch = comics.slice(offset, offset + COMIC_QUERY_BATCH);
      const resolved = [];
      for (const comic of batch) {
        const comicId = await upsertComic(
          conn,
          comic.title,
          comic.author,
          comic.chapters[0]?.images[0]?.path ?? null,
        );
        if (comicId.new) newComicCount++;
        scannedIds.add(comicId.id);
        resolved.push({ comic, comicId });
      }
      const ids = [...new Set(resolved.map((item) => item.comicId.id))];
      const batchChapters = await getExistingChapters(conn, ids);
      const batchImages = await getExistingImages(conn, ids);
      const visitedComics = new Set<number>();
      for (let index = 0; index < resolved.length; index++) {
        const { comic, comicId } = resolved[index]!;
        progress("导入", offset + index + 1, total, comic.title.slice(0, 35));
        // 同一漫画在输入中重复出现时，后一次必须看到前一次提交的索引。
        const repeated = visitedComics.has(comicId.id);
        visitedComics.add(comicId.id);
        const existingChapters = repeated
          ? await getExistingChapters(conn, [comicId.id])
          : batchChapters.filter((chapter) => chapter.comic_id === comicId.id);
        const imagesByChapter = repeated
          ? await getExistingImages(conn, [comicId.id])
          : batchImages;
        const chapterChanges = new Map<number, number>();
        const visitedChapters = new Set<number>();

        for (let ci = 0; ci < comic.chapters.length; ci++) {
          const chapter = comic.chapters[ci]!;
          const existing = existingChapters.find(
            (c) => c.title === chapter.name,
          );
          let chapterId: number;
          if (existing) {
            chapterId = existing.id;
            if (existing.sort_order !== ci) chapterChanges.set(chapterId, ci);
            else chapterChanges.delete(chapterId);
          } else {
            const [result] = await conn.execute<mysql.ResultSetHeader>(
              "INSERT INTO chapters (comic_id, title, sort_order) VALUES (?, ?, ?)",
              [comicId.id, chapter.name, ci],
            );
            chapterId = result.insertId;
            newChapterCount++;
          }

          // 根图片与同名子目录可能映射到同一章节，后一次必须看到前一次写入。
          const source = visitedChapters.has(chapterId)
            ? await getExistingImages(conn, [comicId.id], chapterId)
            : imagesByChapter;
          visitedChapters.add(chapterId);
          const existingImages = source.get(chapterId);
          let inserted: Value[][] = [];
          let changed: ChangedRow[] = [];

          for (let pi = 0; pi < chapter.images.length; pi++) {
            const img = chapter.images[pi]!;
            const current = existingImages?.get(img.filename);
            // 扫描结果仅带入数据库中已知的尺寸，不为生成本地文件读取图片。
            img.width = current?.path === img.path ? current.width : null;
            img.height = current?.path === img.path ? current.height : null;
            if (!current) {
              inserted.push([
                chapterId,
                img.filename,
                img.path,
                pi,
                null,
                null,
              ]);
              newImageCount++;
              if (inserted.length === BATCH_SIZE) {
                await insertImages(conn, inserted);
                inserted = [];
              }
            } else if (
              current.path !== img.path ||
              current.page_number !== pi
            ) {
              changed.push({
                id: current.id,
                // 路径变化后等待阅读时补齐；只重排页码则保留已有尺寸。
                values: [
                  img.path,
                  pi,
                  current.path === img.path ? current.width : null,
                  current.path === img.path ? current.height : null,
                ],
              });
              if (changed.length === BATCH_SIZE) {
                await updateRows(
                  conn,
                  "images",
                  ["path", "page_number", "width", "height"],
                  changed,
                );
                changed = [];
              }
            }
          }
          await insertImages(conn, inserted);
          await updateRows(
            conn,
            "images",
            ["path", "page_number", "width", "height"],
            changed,
          );
        }

        await updateRows(
          conn,
          "chapters",
          ["sort_order"],
          [...chapterChanges].map(([id, order]) => ({ id, values: [order] })),
        );
      }
    }

    // 只有完整导入成功后才提交删除/恢复状态；失败时保留之前的可见状态。
    const [dbComics] = await conn.query<mysql.RowDataPacket[]>(
      "SELECT id, title, author, cover_path, source_root, deleted_at FROM comics",
    );
    let missingCount = 0;
    const changes: Array<{ id: number; present: boolean }> = [];
    for (const row of dbComics) {
      const present = scannedIds.has(row.id);
      const belongs =
        sourceRoot !== undefined &&
        (row.source_root != null
          ? path.relative(sourceRoot, path.resolve(row.source_root)) === ""
          : typeof row.cover_path === "string" &&
            insideRoot(sourceRoot, row.cover_path));
      if (present && sourceRoot !== undefined) {
        if (
          row.deleted_at != null ||
          row.source_root == null ||
          path.relative(sourceRoot, path.resolve(row.source_root)) !== ""
        )
          changes.push({ id: row.id, present: true });
      } else if (!present && (belongs || sourceRoot === undefined)) {
        console.log(
          `\n[missing] 磁盘上未找到: ${row.title}${row.author ? ` (${row.author})` : ""}`,
        );
        missingCount++;
        if (belongs && row.deleted_at == null)
          changes.push({ id: row.id, present: false });
      } else if (
        !present &&
        sourceRoot !== undefined &&
        row.source_root == null
      ) {
        console.log(`\n[skip] 无法确认漫画库归属，保留: ${row.title}`);
      }
    }
    if (changes.length) {
      await conn.beginTransaction();
      try {
        for (const change of changes) {
          await conn.execute(
            change.present
              ? "UPDATE comics SET source_root = ?, deleted_at = NULL WHERE id = ?"
              : "UPDATE comics SET source_root = ?, deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL",
            [sourceRoot!, change.id],
          );
        }
        await conn.commit();
      } catch (error) {
        await conn.rollback();
        throw error;
      }
    }

    done(
      `导入完成 — 新增漫画: ${newComicCount}  新增章节: ${newChapterCount}  新增图片: ${newImageCount}` +
        (missingCount > 0
          ? `  磁盘缺失${sourceRoot === undefined ? "（未标记）" : "（已软删除）"}: ${missingCount}`
          : ""),
    );
    checkConnection();
    await afterImport?.(comics);
    checkConnection();
  } finally {
    // 会话结束隐式释放本会话持有的锁；竞争失败者不会释放其他会话的锁。
    try {
      await closeImportConnection(conn);
    } catch (error) {
      closeFailed = true;
      closeError = error;
    }
  }
  // 正文失败会直接向外抛出；只有正文成功时才报告关闭失败。
  if (closeFailed) throw closeError;
}

async function closeImportConnection(conn: mysql.Connection) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      conn.end(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("导入连接关闭超时，已强制断开；请稍后重试")),
          5000,
        );
      }),
    ]);
  } catch (error) {
    conn.destroy();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function insideRoot(root: string, file: string) {
  const relative = path.relative(root, path.resolve(file));
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

async function insertImages(conn: mysql.Connection, rows: Value[][]) {
  if (!rows.length) return;
  await conn.query(
    `INSERT INTO images (chapter_id, filename, path, page_number, width, height) VALUES ${rows.map(() => "(?, ?, ?, ?, ?, ?)").join(", ")}`,
    rows.flat(),
  );
}

// 表和列均由本模块的固定调用提供，数据全部通过参数传递。
// query 避免为每种批次长度保留一份服务端预编译语句。
async function updateRows(
  conn: mysql.Connection,
  table: "images" | "chapters",
  columns: string[],
  rows: ChangedRow[],
) {
  for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
    const batch = rows.slice(offset, offset + BATCH_SIZE);
    const parameters: Value[] = [];
    const assignments = columns.map((column, index) => {
      const cases = batch.map((row) => {
        parameters.push(row.id, row.values[index]!);
        return "WHEN ? THEN ?";
      });
      return `${column} = CASE id ${cases.join(" ")} ELSE ${column} END`;
    });
    parameters.push(...batch.map((row) => row.id));
    await conn.query(
      `UPDATE ${table} SET ${assignments.join(", ")} WHERE id IN (${batch.map(() => "?").join(", ")})`,
      parameters,
    );
  }
}

async function upsertComic(
  conn: mysql.Connection,
  title: string,
  author: string | null,
  coverPath: string | null,
): Promise<{ id: number; new: boolean }> {
  const [rows] = await conn.execute<mysql.RowDataPacket[]>(
    "SELECT id, cover_path, author FROM comics WHERE title = ?",
    [title],
  );
  const match = rows.find((r) => (r.author ?? null) === (author ?? null));
  if (match) {
    if (coverPath != null && match.cover_path !== coverPath) {
      await conn.execute("UPDATE comics SET cover_path = ? WHERE id = ?", [
        coverPath,
        match.id,
      ]);
    }
    return { id: match.id, new: false };
  }

  const [result] = await conn.execute<mysql.ResultSetHeader>(
    "INSERT INTO comics (title, author, cover_path) VALUES (?, ?, ?)",
    [title, author, coverPath],
  );
  return { id: result.insertId, new: true };
}

async function getExistingChapters(
  conn: mysql.Connection,
  comicIds: number[],
): Promise<
  Array<{ id: number; comic_id: number; title: string; sort_order: number }>
> {
  const [rows] = await conn.query<mysql.RowDataPacket[]>(
    `SELECT id, comic_id, title, sort_order FROM chapters WHERE comic_id IN (${comicIds.map(() => "?").join(", ")})`,
    comicIds,
  );
  return rows as Array<{
    id: number;
    comic_id: number;
    title: string;
    sort_order: number;
  }>;
}

async function getExistingImages(
  conn: mysql.Connection,
  comicIds: number[],
  chapterId?: number,
): Promise<Map<number, Map<string, ImageRow>>> {
  const [rows] = await conn.query<ImageRow[]>(
    `SELECT images.id, images.chapter_id, images.filename, images.path, images.page_number, images.width, images.height FROM images INNER JOIN chapters ON chapters.id = images.chapter_id WHERE chapters.comic_id IN (${comicIds.map(() => "?").join(", ")})` +
      (chapterId === undefined ? "" : " AND images.chapter_id = ?"),
    chapterId === undefined ? comicIds : [...comicIds, chapterId],
  );
  const grouped = new Map<number, Map<string, ImageRow>>();
  for (const row of rows) {
    let chapter = grouped.get(row.chapter_id);
    if (!chapter) {
      chapter = new Map();
      grouped.set(row.chapter_id, chapter);
    }
    chapter.set(row.filename, row);
  }
  return grouped;
}
