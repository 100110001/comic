import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  ReportRow,
  ReportPage,
  ReportQuery,
} from "../../contracts/report.ts";

// 文件由主进程分配，仅把本次路径交给固定工作进程。完成后才允许读取。
const files = new Map<string, string>();
const ttl = 30 * 60_000;
export function allocateReport(id: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comic-report-"));
  const file = path.join(dir, "rows.db");
  files.set(id, file);
  return file;
}
export function expireReport(id: string) {
  const file = files.get(id);
  if (!file) return;
  files.delete(id);
  try {
    fs.unlinkSync(file);
  } catch {
    /* 任务可能在建表前退出 */
  }
  try {
    fs.rmdirSync(path.dirname(file));
  } catch {
    /* 不递归清理未知文件 */
  }
}
export function finishReport(id: string, ok: boolean) {
  if (!files.has(id)) return;
  if (!ok) {
    expireReport(id);
    return;
  }
  setTimeout(() => expireReport(id), ttl).unref();
}
export type AddRow = (row: ReportRow) => void;
export async function writeReport<T>(
  file: string | undefined,
  build: (add?: AddRow) => Promise<T>,
) {
  if (!file) return build();
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "PRAGMA journal_mode=OFF;PRAGMA page_size=4096;PRAGMA max_page_count=8192;CREATE TABLE entries(book TEXT,kind TEXT,search TEXT,body TEXT);BEGIN",
    );
    const put = db.prepare("INSERT INTO entries VALUES(?,?,?,?)");
    const result = await build((row) => {
      const body = JSON.stringify(row);
      if (Buffer.byteLength(body) > 64 * 1024) throw Error("单条记录过大");
      put.run(
        row.book,
        row.kind,
        [row.book, row.file, row.before, row.after].join("\n").toLowerCase(),
        body,
      );
    });
    db.exec("CREATE INDEX by_book ON entries(book);COMMIT");
    return result;
  } finally {
    db.close();
  }
}
export function readReport(
  id: string,
  query: ReportQuery,
): ReportPage | undefined {
  const file = files.get(id);
  if (!file) return;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const { total, books } = db
      .prepare("SELECT count(*) total,count(DISTINCT book) books FROM entries")
      .get() as { total: number; books: number };
    const groups = db
      .prepare(
        "SELECT kind,count(*) count FROM entries GROUP BY kind ORDER BY count DESC,kind",
      )
      .all() as ReportPage["groups"];
    const where =
      " WHERE (?='' OR kind=?) AND (?='' OR book=?) AND instr(search,?)>0";
    const args = [
      query.kind ?? "",
      query.kind ?? "",
      query.book ?? "",
      query.book ?? "",
      query.q?.trim().toLowerCase() ?? "",
    ];
    const matches = Number(
      db.prepare("SELECT count(*) n FROM entries" + where).get(...args)!.n,
    );
    const pages = Math.max(1, Math.ceil(matches / 25)),
      page = Math.min(Number(query.page ?? 1), pages);
    const rows = db
      .prepare(
        "SELECT body FROM entries" +
          where +
          " ORDER BY book,rowid LIMIT 25 OFFSET ?",
      )
      .all(...args, (page - 1) * 25)
      .map((r) => JSON.parse(String(r.body)) as ReportRow);
    return { total, books, groups, matches, pages, page, rows };
  } finally {
    db.close();
  }
}

export function reportAvailable(id: string) {
  return files.has(id);
}
