import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";
import { config } from "../config";
import type { LibraryPaths } from "../utils/library-paths";
import { withImportLock } from "../utils/import-lock";
import { parsePort } from "../utils/config-input";
import type { HealthResult } from "../contracts/maintenance-result";

interface Row extends mysql.RowDataPacket {
  chapter: number;
  title: string;
  name: string;
  path: string | null;
  source: string | null;
}
export function auditLibrary(
  library: LibraryPaths,
  rows: Pick<Row, "chapter" | "name" | "title" | "path" | "source">[],
): HealthResult {
  const root = library.root;
  if (!root || !fs.statSync(root).isDirectory())
    throw Error("无法读取漫画根目录");
  const counts = new Map<string, number>();
  const samples: HealthResult["items"] = [];
  const report = (kind: string, file: string, advice: string) => {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    if (samples.length < 200)
      samples.push({ kind, file: file.slice(0, 250), advice });
  };
  const key = (value: string) =>
    process.platform === "win32" ? value.toLowerCase() : value;
  const disk = new Set<string>(),
    indexed = new Set<string>(),
    unknown = new Set<string>();
  const books = new Map<string, string>();
  function visit(dir: string, depth: number) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
    } catch {
      unknown.add(key(dir));
      report("无法检查", dir || ".", "核对挂载和目录读取权限");
      return;
    }
    const numbers: number[] = [];
    for (const entry of entries) {
      const file = dir ? dir + "/" + entry.name : entry.name;
      if (entry.isSymbolicLink() || depth >= 12) {
        unknown.add(key(file));
        report("无法检查", file, "链接或嵌套过深，人工核对");
        continue;
      }
      if (entry.isDirectory()) {
        if (depth === 0) {
          const id = entry.name
            .trim()
            .replace(/^\[([^\]]+)\]\s*/, "[$1]")
            .toLowerCase();
          const first = books.get(id);
          if (first)
            report("疑似重复", file, "对照同名目录 " + first.slice(0, 64));
          else books.set(id, file);
        }
        visit(file, depth + 1);
        continue;
      }
      if (!entry.isFile() || !/\.(jpe?g|png|webp|gif|avif)$/i.test(entry.name))
        continue;
      disk.add(key(file));
      if (depth > 2 || depth === 0 || file.startsWith("."))
        report("异常目录", file, "核对扫描层级与隐藏目录");
      const match = /^(\d{1,9})\./.exec(entry.name);
      if (match) numbers.push(Number(match[1]));
    }
    numbers.sort((a, b) => a - b);
    for (let i = 1; i < numbers.length; i++)
      if (numbers[i]! > numbers[i - 1]! + 1)
        report(
          "疑似缺页",
          dir,
          `核对 ${numbers[i - 1]} 至 ${numbers[i]} 之间的编号`,
        );
  }
  visit("", 0);
  const chapters = new Map<number, string>();
  for (const row of rows) {
    if (row.source && !library.owns(row.source)) continue;
    const relative = library.resolve(row.path)?.relative;
    if (!relative) {
      if (row.path) report("无法检查", row.title, "图片路径归属不明");
      else if (row.source)
        chapters.set(row.chapter, row.title + "/" + row.name);
      continue;
    }
    const file = key(relative);
    indexed.add(file);
    if (!disk.has(file)) {
      const parts = file.split("/");
      if (
        !unknown.has("") &&
        !parts.some((_, i) => unknown.has(parts.slice(0, i + 1).join("/")))
      )
        report("失效索引", relative, "检查原件、目录改名和挂载");
    }
  }
  for (const name of chapters.values())
    report("空章节", name, "检查章节内图片");
  for (const file of disk)
    if (!indexed.has(file))
      report("未入库图片", file, "核对目录结构后再预览同步");
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return {
    readOnly: true,
    total,
    truncated: total > samples.length,
    items: samples,
    groups: [...counts].map(([kind, count]) => ({ kind, count })),
    images: disk.size,
  };
}

export async function libraryHealth() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST ?? "localhost",
    port: parsePort(process.env.DB_PORT, "DB_PORT", 3306),
    database: process.env.DB_NAME ?? "comic",
    user: process.env.DB_USER ?? "root",
    password: process.env.DB_PASSWORD,
  });
  let result: HealthResult | undefined;
  await withImportLock(conn, async (check) => {
    const [rows] = await conn.query<Row[]>(
      "SELECT c.title, c.source_root AS source, ch.id AS chapter, ch.title AS name, i.path FROM comics c JOIN chapters ch ON ch.comic_id=c.id LEFT JOIN images i ON i.chapter_id=ch.id WHERE c.deleted_at IS NULL",
    );
    result = auditLibrary(config.library, rows);
    check();
  });
  return result!;
}
if (require.main === module) {
  if (process.argv.length !== 2) throw Error("书库检查不接受参数");
  libraryHealth()
    .then((data) => console.log(JSON.stringify(data)))
    .catch(() => {
      console.error("书库检查失败，请核对目录、维护锁及数据库");
      process.exitCode = 1;
    });
}
