import { transaction } from "../db/sqlite.ts";
import "../load-env.ts";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { getTableColumns } from "drizzle-orm";
import { compactLibrary } from "../db/image-paths.ts";
import { MAX_IMAGE_ID } from "../utils/image-input.ts";
import type { DatabaseSync } from "node:sqlite";
import * as schema from "../db/schema.ts";
import {
  createSnapshotFile,
  openStorage,
  isReadOnly,
  verifyIntegrity,
} from "../db/storage.ts";
import { acquireLocalMaintenanceLock } from "../utils/local-maintenance-lock.ts";

// 只解析导出文件的固定语法，SQL 标识符全部由本地表定义提供。
const tables = {
  comics: schema.comics,
  chapters: schema.chapters,
  images: schema.images,
  favorites: schema.favorites,
  favorite_authors: schema.favoriteAuthors,
  reading_progress: schema.readingProgress,
};
type Table = keyof typeof tables;
type Cell = string | number | null;
const names = Object.keys(tables) as Table[];
function tableName(name: string): Table {
  if (!Object.hasOwn(tables, name)) throw new Error("未知数据表");
  return name as Table;
}
const escapes: Record<string, string> = {
  "0": "\0",
  n: "\n",
  t: "\t",
  r: "\r",
  b: "\b",
  Z: "\x1a",
  "'": "'",
  "\\": "\\",
  '"': '"',
};

function values(input: string) {
  const row: Cell[] = [];
  const token = /\s*(NULL|\d+|'(?:[^'\\]|\\.|'')*')\s*(,|$)/y;
  let offset = 0;
  do {
    token.lastIndex = offset;
    const match = token.exec(input);
    if (!match) throw new Error("只允许单行记录和受支持的字面值");
    const [, raw, comma] = match;
    if (raw === "NULL") row.push(null);
    else if (raw.startsWith("'")) {
      row.push(
        raw.slice(1, -1).replace(/''|\\(.)/g, (_, code?: string) => {
          if (!code) return "'";
          if (!Object.hasOwn(escapes, code)) throw new Error("不支持的转义");
          return escapes[code];
        }),
      );
    } else {
      if (!Number.isSafeInteger(Number(raw))) throw new Error("整数越界");
      row.push(Number(raw));
    }
    if (!comma) return row;
    offset = token.lastIndex;
  } while (offset < input.length);
  throw new Error("记录缺少字段");
}
type Parsed = {
  columns: string[];
  order: number[];
  rows: Cell[][];
  next?: number;
  minSequence?: number;
};
function parse(bytes: Buffer) {
  const data = new Map<Table, Parsed>();
  const lines = new TextDecoder("utf8", { fatal: true })
    .decode(bytes)
    .split(/\r?\n/);
  let header = false,
    ddl: Table | undefined,
    done = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("--")) continue;
    if (header) {
      if (line === "*/") header = false;
      continue;
    }
    if (line === "/*" && data.size === 0) {
      header = true;
      continue;
    }
    if (done) throw new Error("结束标记后存在额外内容");
    if (ddl) {
      const t = data.get(ddl)!;
      const column = /^`(\w+)`\s+/.exec(line);
      if (column) {
        const index = t.columns.indexOf(column[1]);
        if (index < 0 || t.order.includes(index))
          throw new Error("未知或重复列");
        t.order.push(index);
      } else if (/^\) ENGINE\s*=\s*InnoDB\b[^;]*;$/.test(line)) {
        const next = /AUTO_INCREMENT\s*=\s*(\d+)/.exec(line);
        if (next) t.next = Number(next[1]);
        const missing = t.columns.filter((_, n) => !t.order.includes(n));
        if (
          missing.length &&
          !(
            ddl === "reading_progress" &&
            missing.every((c) => ["image_id", "revision"].includes(c))
          )
        )
          throw new Error("缺少必填列");
        ddl = undefined;
      } else if (
        !/^(PRIMARY KEY|UNIQUE INDEX|INDEX|CONSTRAINT)\s+[^;]+$/.test(line)
      )
        throw new Error("建表结构不受支持");
      continue;
    }
    if (line === "SET FOREIGN_KEY_CHECKS = 1;") {
      done = true;
      continue;
    }
    if (/^SET (NAMES utf8mb4|FOREIGN_KEY_CHECKS = 0);$/.test(line)) continue;
    const drop = /^DROP TABLE IF EXISTS `(\w+)`;$/.exec(line);
    if (drop) {
      tableName(drop[1]);
      continue;
    }
    const create = /^CREATE TABLE `(\w+)`\s*\($/.exec(line);
    if (create) {
      ddl = tableName(create[1]);
      if (data.has(ddl)) throw new Error("重复定义表");
      const columns = Object.values(getTableColumns(tables[ddl]))
        .map((c) => c.name)
        .filter((c) => c !== "image_dir");
      data.set(ddl, { columns, order: [], rows: [] });
      continue;
    }
    const insert = /^INSERT INTO `(\w+)` VALUES \((.*)\);$/.exec(line);
    if (!insert) throw new Error("未知语句或记录不完整，第 " + (i + 1) + " 行");
    const table = tableName(insert[1]),
      t = data.get(table);
    const fields = values(insert[2]);
    if (!t || fields.length !== t.order.length)
      throw new Error("列数不符，第 " + (i + 1) + " 行");
    const row: Cell[] = t.columns.map((c) => (c === "revision" ? 0 : null));
    t.order.forEach((index, n) => (row[index] = fields[n]));
    t.rows.push(row);
  }
  if (!done || ddl || header || data.size !== names.length)
    throw new Error("导出不完整，请检查表与结束标记");
  for (const [name, t] of data) {
    t.rows.sort((a, b) => Number(a[0]) - Number(b[0]));
    if (
      t.rows.some(
        (r, i) =>
          typeof r[0] !== "number" || r[0] < 1 || r[0] === t.rows[i - 1]?.[0],
      )
    )
      throw new Error(name + " 主键重复或无效");
    if (
      t.next !== undefined &&
      (!Number.isSafeInteger(t.next) ||
        t.next <= Number(t.rows.at(-1)?.[0] ?? 0))
    )
      throw new Error(name + " 自增高水位无效");
  }
  // 断点可能引用已清理的图片。新图若复用该 ID，阅读器会误认原图仍在。
  const images = data.get("images")!;
  const progress = data.get("reading_progress")!;
  const imageId = progress.columns.indexOf("image_id");
  let highest = Number(images.rows.at(-1)?.[0] ?? 0);
  for (const row of progress.rows) {
    const ref = row[imageId];
    if (typeof ref === "number") highest = Math.max(highest, ref);
  }
  // 下一个 ID 为上限加一表示已耗尽，仍允许保留并读取已有图片和断点。
  if (
    highest > MAX_IMAGE_ID ||
    (images.next !== undefined && images.next - 1 > MAX_IMAGE_ID)
  )
    throw new Error("图片 ID 或自增序列超出阅读进度支持范围");
  if (images.next !== undefined && images.next <= highest)
    throw new Error("图片自增高水位与历史断点引用冲突，请核对导出文件");
  if (images.next === undefined && highest > 0) images.minSequence = highest;
  return data;
}

function load(sqlite: DatabaseSync, data: Map<Table, Parsed>) {
  transaction(sqlite, () => {
    for (const name of names) {
      const { columns, rows, next, minSequence } = data.get(name)!;
      const insert = sqlite.prepare(
        "INSERT INTO " +
          name +
          " (" +
          columns.join(",") +
          ") VALUES (" +
          columns.map(() => "?").join(",") +
          ")",
      );
      for (const row of rows) insert.run(...row);
      // AUTO_INCREMENT 是下一个 ID，SQLite 的 seq 是已分配的最大 ID。
      const sequence = next === undefined ? minSequence : next - 1;
      if (sequence !== undefined) {
        sqlite.prepare("DELETE FROM sqlite_sequence WHERE name=?").run(name);
        sqlite
          .prepare("INSERT INTO sqlite_sequence(name,seq) VALUES(?,?)")
          .run(name, sequence);
      }
    }
  });
}

function compare(sqlite: DatabaseSync, data: Map<Table, Parsed>) {
  const counts: Record<string, number> = {};
  for (const name of names) {
    const { rows, columns, next, minSequence } = data.get(name)!;
    const source = createHash("sha256"),
      target = createHash("sha256");
    let index = 0;
    for (const actual of sqlite
      .prepare(
        "SELECT * FROM " +
          (name === "images" ? "image_paths" : name) +
          " ORDER BY " +
          columns[0],
      )
      .iterate() as Iterable<Record<string, Cell>>) {
      const expected = rows[index++];
      if (!expected) throw new Error(name + " 出现额外记录");
      const actualRow = columns.map((c) => actual[c]);
      const field = columns.find((_, i) => actualRow[i] !== expected[i]);
      if (field)
        throw new Error(
          name + " 主键 " + expected[0] + " 字段 " + field + " 不一致",
        );
      source.update(JSON.stringify(expected));
      target.update(JSON.stringify(actualRow));
    }
    if (index !== rows.length || source.digest("hex") !== target.digest("hex"))
      throw new Error(name + " 行数或内容不符");
    counts[name] = index;
    if (next !== undefined || name === "images") {
      const sequence = sqlite
        .prepare("SELECT seq FROM sqlite_sequence WHERE name=?")
        .get(name)?.seq;
      // 空图片表可能尚未生成自增记录。
      if (
        sequence === undefined &&
        next === undefined &&
        minSequence === undefined
      )
        continue;
      if (
        typeof sequence !== "number" ||
        !Number.isSafeInteger(sequence) ||
        (name === "images" && (sequence < 0 || sequence > MAX_IMAGE_ID)) ||
        (next !== undefined && sequence !== next - 1) ||
        (minSequence !== undefined && sequence < minSequence)
      )
        throw new Error(name + " 自增高水位不符");
    }
  }
  const bad = sqlite
    .prepare(
      `SELECT p.comic_id FROM reading_progress p
 JOIN chapters c ON c.id=p.chapter_id LEFT JOIN images i ON i.id=p.image_id
 WHERE c.comic_id<>p.comic_id OR (i.id IS NOT NULL AND i.chapter_id<>p.chapter_id)
 OR p.page_number >= (SELECT count(*) FROM images WHERE chapter_id=p.chapter_id) LIMIT 1`,
    )
    .get();
  if (bad) throw new Error("阅读进度归属或页码异常");
  return counts;
}

export async function importDump(file: string, dest: string, verify = false) {
  const bytes = readFileSync(file);
  const parsed = parse(bytes);
  const summary = {
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    counts: {},
  };
  if (!verify) {
    if (isReadOnly()) throw new Error("只读模式禁止导入");
    const release = acquireLocalMaintenanceLock();
    try {
      await createSnapshotFile(dest, async (temp) => {
        const { sqlite } = openStorage(temp, false, true);
        try {
          load(sqlite, parsed);
          compactLibrary(sqlite);
          sqlite.exec("VACUUM");
          summary.counts = compare(sqlite, parsed);
        } finally {
          sqlite.close();
        }
      });
    } finally {
      release();
    }
  } else {
    const { sqlite } = openStorage(dest, true);
    try {
      verifyIntegrity(sqlite);
      summary.counts = compare(sqlite, parsed);
    } finally {
      sqlite.close();
    }
  }
  return summary;
}
if (import.meta.main) {
  const [file, dest, mode, ...extra] = process.argv.slice(2);
  if (
    !file ||
    !dest ||
    (mode !== undefined && mode !== "--verify") ||
    extra.length
  ) {
    console.error("用法：db:import <导出文件> <新库文件> [--verify]");
    process.exitCode = 1;
  } else
    void importDump(file, dest, !!mode)
      .then((result) => console.log(JSON.stringify(result)))
      .catch((e: unknown) => {
        console.error(
          "离线迁移失败",
          e instanceof Error &&
            /^[\u4e00-\u9fff]|^(comics|images|chapters|favorites|favorite_authors|reading_progress) /.test(
              e.message,
            )
            ? e.message
            : "请检查输入格式、路径、唯一性和数据约束",
        );
        process.exitCode = 1;
      });
}
