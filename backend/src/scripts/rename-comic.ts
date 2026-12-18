import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import mysql from "mysql2/promise";
import { withImportLock } from "../utils/import-lock";
import { config } from "../config";
import { LibraryPaths } from "../utils/library-paths";
import { IMAGE_EXTS, parseFolderName } from "./scan";

type Book = {
  id: number;
  title: string;
  author: string | null;
  source_root: string | null;
  cover_path: string;
  favorite: number;
  chapter_id: number | null;
  page_number: number | null;
  revision: number | null;
  deleted_at: Date | null;
  image_id: number | null;
};
type Page = { id: number; path: string };
const reject = (reason: string): never => {
  throw new Error(reason);
};
export function renamePlan(
  library: LibraryPaths,
  book: Book,
  pages: Page[],
  folder: string,
  collision: boolean,
  siblings?: string[],
) {
  if (
    !library.root ||
    !folder ||
    folder.startsWith(".") ||
    /[\\/:\0]/.test(folder) ||
    folder !== folder.trim()
  )
    reject("需要直接子目录的名称");
  const next = parseFolderName(folder);
  const cover = library.resolve(book.cover_path);
  if (!cover || (book.source_root && !library.owns(book.source_root)))
    return reject("原书库归属不明");
  const old = cover.relative.split("/")[0]!;
  if (collision) reject("目标已入库，禁止覆盖或合并");
  if (
    !pages.length ||
    !next.title ||
    (next.title === book.title && next.author === book.author)
  )
    reject("无图片或仅换盘，无需改名");
  const root = library.root;
  const names = siblings ?? fs.readdirSync(root);
  if (names.includes(old) || !names.includes(folder))
    reject("原目录仍存在或目标目录不存在");
  if (
    names.filter((n) => {
      const parsed = parseFolderName(n);
      return parsed.title === next.title && parsed.author === next.author;
    }).length !== 1
  )
    reject("存在同名歧义");
  const files = new Set<string>();
  function walk(dir: string) {
    if (fs.lstatSync(dir).isSymbolicLink()) reject("不支持链接目录");
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const target = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) reject("不支持链接");
      if (entry.isDirectory()) {
        if (dir !== path.join(root, folder)) reject("目录层级有歧义");
        walk(target);
      } else if (
        entry.isFile() &&
        IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())
      )
        files.add(target);
    }
  }
  walk(path.join(root, folder));
  function move(stored: string) {
    const item = library.resolve(stored);
    if (!item?.relative.startsWith(old + "/"))
      return reject("存在其他目录的索引");
    const file = path.join(root, folder, item.relative.slice(old.length + 1));
    if (!files.has(file)) reject("原图片与目标不匹配");
    return file;
  }
  const newCover = library.store(move(book.cover_path));
  const updates = pages.map((p) => {
    const file = move(p.path);
    files.delete(file);
    const stat = fs.statSync(file);
    return {
      id: p.id,
      path: library.store(file),
      size: stat.size,
      mtime: stat.mtimeMs,
      ctime: stat.ctimeMs,
    };
  });
  if (files.size) reject("新目录存在额外图片");
  const confirmation = createHash("sha256")
    .update(
      JSON.stringify([
        config.db.host,
        config.db.port,
        config.db.name,
        root,
        book,
        folder,
        newCover,
        updates,
      ]),
    )
    .digest("hex");
  return { next, newCover, updates, confirmation };
}
// 只列出相对图片路径集合完全一致的候选。仍须选定目录再单独预览。
export function renameCandidates(
  library: LibraryPaths,
  book: Book,
  pages: Page[],
  known: Set<string>,
) {
  if (!library.root) return reject("需要配置书库目录");
  const entries = fs.readdirSync(library.root, { withFileTypes: true });
  const names = entries.map((e) => e.name);
  const candidates: string[] = [];
  const issues: { folder: string; reason: string }[] = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith(".") || known.has(e.name))
      continue;
    try {
      renamePlan(library, book, pages, e.name, false, names);
      candidates.push(e.name);
    } catch (error) {
      const reason =
        error instanceof Error && !("code" in error)
          ? error.message
          : "读取失败";
      issues.push({ folder: e.name, reason });
    }
  }
  return { candidates, ambiguous: candidates.length > 1, issues };
}

export async function renameComic(
  id: number,
  folder?: string,
  confirm?: string,
) {
  const { name: database, host, port, user, password } = config.db;
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
  });
  await withImportLock(conn, async (check) => {
    await conn.beginTransaction();
    try {
      const [books] = await conn.execute<(Book & mysql.RowDataPacket)[]>(
        "SELECT c.id,c.title,c.author,c.source_root,c.cover_path,c.deleted_at, f.comic_id AS favorite,r.chapter_id,r.page_number,r.image_id,r.revision FROM comics c LEFT JOIN favorites f ON f.comic_id=c.id LEFT JOIN reading_progress r ON r.comic_id=c.id WHERE c.id=? FOR UPDATE",
        [id],
      );
      const book = books[0];
      if (!book) throw Error("没有对应漫画");
      const [pages] = await conn.execute<(Page & mysql.RowDataPacket)[]>(
        "SELECT i.id,i.path FROM chapters ch JOIN images i ON i.chapter_id=ch.id WHERE ch.comic_id=? ORDER BY i.id FOR UPDATE",
        [id],
      );
      const context = {
        id,
        from: book.title,
        author: book.author,
        favorite: !!book.favorite,
        chapterId: book.chapter_id,
        page: book.page_number,
        imageId: book.image_id,
        deletedAt: book.deleted_at,
        willRestore: book.deleted_at != null,
        notice:
          "仅核对相对文件名，无法证明内容相同。请在各设备的详情 → 书库管理 → 改名影响中核对本机记录。",
      };
      if (folder === undefined) {
        if (confirm) throw Error("需要明确指定新目录");
        const [others] = await conn.query<mysql.RowDataPacket[]>(
          "SELECT cover_path FROM comics WHERE id<>?",
          [id],
        );
        const known = new Set<string>();
        for (const row of others) {
          const name = config.library
            .resolve(row.cover_path)
            ?.relative.split("/")[0];
          if (name) known.add(name);
        }
        const options = renameCandidates(config.library, book, pages, known);
        check();
        await conn.rollback();
        console.log(JSON.stringify({ ...context, ...options }));
        return;
      }
      const target = parseFolderName(folder);
      const [collision] = await conn.execute<mysql.RowDataPacket[]>(
        "SELECT id FROM comics WHERE title=? AND author <=> ? AND id<>? FOR UPDATE",
        [target.title, target.author, id],
      );
      const plan = renamePlan(
        config.library,
        book,
        pages,
        folder,
        collision.length > 0,
      );
      if (!confirm) {
        await conn.rollback();
        console.log(
          JSON.stringify({
            ...context,
            folder,
            to: plan.next,
            matched: pages.length,
            confirmation: plan.confirmation,
          }),
        );
        return;
      }
      if (confirm !== plan.confirmation) throw Error("预览已变化");
      await conn.execute(
        "UPDATE comics SET title=?,author=?,cover_path=?,source_root=?,deleted_at=NULL WHERE id=?",
        [
          plan.next.title,
          plan.next.author,
          plan.newCover,
          config.library.identity,
          id,
        ],
      );
      for (const page of plan.updates)
        await conn.execute(
          "UPDATE images SET path=?,width=NULL,height=NULL WHERE id=?",
          [page.path, page.id],
        );
      check();
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    }
    console.log("已保留原 ID 完成改名");
    await (await import("./clear-cache")).clearCache(true);
  });
}
if (require.main === module) {
  const args = process.argv.slice(2);
  if (
    !/^[1-9]\d{0,9}$/.test(args[0] ?? "") ||
    !(
      args.length === 1 ||
      args.length === 2 ||
      (args.length === 4 &&
        args[2] === "--confirm" &&
        /^[a-f0-9]{64}$/.test(args[3]!))
    )
  )
    throw Error("用法：comics:rename 漫画ID [新目录名 [--confirm 校验码]]");
  renameComic(Number(args[0]), args[1], args[3]).catch((error) => {
    console.error(
      "请核对改名预览与数据库状态",
      error instanceof Error && !("code" in error)
        ? error.message
        : "读取或写入失败",
    );
    process.exitCode = 1;
  });
}
