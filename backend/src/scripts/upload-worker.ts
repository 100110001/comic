import fs from "node:fs";
import path from "node:path";
import { setImmediate as yieldTurn } from "node:timers/promises";
import { config } from "../config.ts";
import { withImportLock, databaseIdentity } from "../utils/import-lock.ts";
import { comicFinder } from "../utils/import-presence.ts";
import {
  check,
  ImportIssue,
  directory,
  digest,
} from "../services/import-source.ts";
import { checksum } from "../services/import-plan.ts";
import {
  inspect,
  space,
  destination,
  saveBackup,
  readPlan,
} from "../services/workspace-files.ts";
import { scanBook, parseFolderName } from "../services/maintenance/scan.ts";
import { indexSelectedBook } from "../services/maintenance/seed.ts";

let stop = false;
process.on("disconnect", () => {
  stop = true;
});
process.on("message", (m) => {
  if (m === "stop") stop = true;
});
const send = (value: object) => {
  if (process.connected) process.send?.(value, () => {});
};
async function run(id: string, identity: string, signature: string) {
  const plan = readPlan(id);
  check(digest(plan) === signature, "任务清单已变化，请重新预览");
  await withImportLock("write", async (db) => {
    check(databaseIdentity(db) === identity, "书库数据库已切换，请重新预览");
    const dest = destination(plan.name);
    const { title, author } = parseFolderName(plan.name);
    const found = comicFinder(db)(title, author);
    check(
      !found ||
        config.library.resolve(found.cover_path)?.relative.split("/")[0] ===
          plan.name,
      "已有索引归属不一致",
    );
    const original = path.join(dest, "original");
    const disk = await inspect(plan.name);
    const existing = fs.existsSync(dest);
    const stage = fs.mkdtempSync(path.join(config.library.root, ".incoming-"));
    const book = path.join(stage, "new");
    const undo: (() => void)[] = [];
    let preserve = false;
    try {
      let offset = 0,
        verified = 0,
        last = 0;
      const incoming = path.join(book, "original");
      fs.mkdirSync(incoming, { recursive: true });
      for (const [i, ch] of plan.chapters.entries()) {
        const old = disk.find((d) => d.name === ch.name);
        check(
          (old?.stamp ?? null) === ch.replace,
          "目标章节已变化，请重新扫描确认",
        );
        check(
          old || !fs.existsSync(path.join(original, ch.name)),
          "章节名称冲突",
        );
        const dir = path.join(incoming, ch.name);
        fs.mkdirSync(dir);
        for (const [j, file] of ch.files.entries()) {
          await yieldTurn();
          if (stop) return;
          const source = path.join(space(id), String(offset++));
          const target = path.join(dir, file.name);
          check(fs.lstatSync(source).isFile(), "暂存图片异常");
          fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
          check(checksum(target) === file.sha, "暂存图片校验失败");
          verified += file.bytes;
          if (Date.now() - last >= 200 || j + 1 === ch.files.length) {
            last = Date.now();
            send({
              progress: {
                verified,
                chapter: ch.name,
                chapterIndex: i + 1,
                filename: file.name,
                current: j + 1,
                pages: ch.files.length,
                message: "复制校验",
              },
            });
          }
        }
        if (old) {
          send({ progress: { message: "备份原章节" } });
          saveBackup(plan.name, old, path.join(original, ch.name));
        }
      }
      const latest = await inspect(plan.name);
      check(
        JSON.stringify(latest) === JSON.stringify(disk) &&
          fs.existsSync(dest) === existing,
        "目标目录已改变",
      );
      if (stop) return;
      send({ progress: { message: "写入书库索引" } });
      // 目录交换和索引提交期间不响应暂停。失败逆序恢复，恢复异常时不清理现场。
      function move(from: string, to: string) {
        check(!fs.existsSync(to), "目标已存在");
        fs.renameSync(from, to);
        undo.push(() => fs.renameSync(to, from));
      }
      if (!existing) move(book, dest);
      else {
        directory(original);
        for (const [i, ch] of plan.chapters.entries()) {
          const target = path.join(original, ch.name);
          if (ch.replace) move(target, path.join(stage, "old-" + i));
          move(path.join(incoming, ch.name), target);
        }
      }
      const scanned = scanBook(dest);
      check(scanned, "目标漫画没有有效章节");
      config.library.validateScan([scanned]);
      db.exec("BEGIN IMMEDIATE");
      try {
        if (found) {
          for (const ch of plan.chapters) {
            const row = db
              .prepare("SELECT id FROM chapters WHERE comic_id=? AND title=?")
              .get(found.id, ch.name);
            if (!row) continue;
            const keep = new Set(ch.files.map((f) => f.name));
            const images = db
              .prepare("SELECT id,filename FROM images WHERE chapter_id=?")
              .all(row.id!);
            for (const image of images) {
              if (!keep.has(String(image.filename))) {
                check(ch.replace, "该章已有其他索引，请先核对书库");
                db.prepare("DELETE FROM images WHERE id=?").run(image.id!);
              }
            }
            db.prepare(
              "UPDATE images SET width=NULL,height=NULL WHERE chapter_id=?",
            ).run(row.id!);
          }
        }
        await indexSelectedBook(db, scanned, config.library);
        if (found) {
          // 替换后优先跟随原图片 ID。原图消失时保留尽可能接近的页码。
          for (const ch of plan.chapters.filter((c) => c.replace)) {
            const progress = db
              .prepare(
                "SELECT p.* FROM reading_progress p JOIN chapters c ON c.id=p.chapter_id WHERE p.comic_id=? AND c.title=?",
              )
              .get(found.id, ch.name);
            if (!progress) continue;
            const page = db
              .prepare(
                "SELECT id,page_number FROM images WHERE chapter_id=? ORDER BY (id IS ?) DESC,abs(page_number-?) LIMIT 1",
              )
              .get(
                progress.chapter_id!,
                progress.image_id!,
                progress.page_number!,
              );
            if (page)
              db.prepare(
                "UPDATE reading_progress SET image_id=?,page_number=?,revision=revision+1,updated_at=datetime('now','localtime') WHERE comic_id=?",
              ).run(page.id!, page.page_number!, found.id);
          }
        }
        db.exec("COMMIT");
      } catch (error) {
        if (db.isTransaction) db.exec("ROLLBACK");
        throw error;
      }
      undo.length = 0;
      send({ done: true });
    } catch (error) {
      preserve = true;
      for (const rollback of undo.reverse()) rollback();
      preserve = false;
      throw error;
    } finally {
      if (!preserve) fs.rmSync(stage, { recursive: true, force: true });
    }
  });
}
process.once(
  "message",
  async (request: { id: string; identity: string; signature: string }) => {
    try {
      await run(request.id, request.identity, request.signature);
    } catch (e) {
      send({
        error:
          e instanceof ImportIssue
            ? e.message
            : "存储、维护锁或数据库异常，已暂停队列，请核对书库",
        halt: !(e instanceof ImportIssue),
      });
    } finally {
      if (process.connected) process.disconnect();
    }
  },
);
