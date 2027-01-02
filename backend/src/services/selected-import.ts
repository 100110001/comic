import fs from "node:fs";
import path from "node:path";
import { config } from "../config.ts";
import { scanBook } from "../scripts/scan.ts";
import { indexSelectedBook } from "../scripts/seed.ts";
import { withImportLock } from "../utils/import-lock.ts";
import { ORIGINAL } from "../utils/comic-layout.ts";
import type {
  ImportLocation,
  ImportPreview,
  ImportProgress,
  ImportRequest,
  SelectedImport,
} from "../contracts/comic-import.ts";
import {
  bookKey,
  checksum,
  fileStamp,
  inspectLibrary,
  type ImportPlan,
} from "./import-plan.ts";
import {
  candidates,
  check,
  digest,
  directory,
  ImportIssue,
  resolveSource,
} from "./import-source.ts";

export function location({
  mode,
  trail,
  offset,
}: ImportLocation): ImportLocation {
  return { mode, trail, offset };
}
export async function previewImport(
  input: ImportLocation,
): Promise<ImportPreview> {
  const { label, paths, total } = candidates(input);
  const base = { ...location(input), label, total };
  if (input.mode === "browse")
    return {
      ...base,
      folders: paths.map((dir) => ({
        id: digest(dir),
        name: path.basename(dir),
      })),
      items: [],
    };
  return withImportLock("read", (sqlite) => {
    const inspect = inspectLibrary(sqlite);
    const items = paths.map((dir) => inspect(dir).item);
    return { ...base, items, folders: [] };
  });
}

type Report = (
  stage: "scan" | "copy" | "verify" | "import",
  progress: ImportProgress,
) => void;
function publish(
  plan: ImportPlan,
  report: Report,
  progress: ImportProgress,
  recheck: () => void,
) {
  if (!plan.pending.length) return;
  const root = config.library.root;
  const staging = fs.mkdtempSync(path.join(root, ".import-"));
  const real = directory(staging);
  try {
    const container = path.join(staging, ORIGINAL);
    fs.mkdirSync(container);
    let last = 0;
    for (const chapter of plan.pending) {
      const dir = path.join(container, chapter.name);
      fs.mkdirSync(dir);
      for (const page of chapter.files) {
        check(fileStamp(page.file) === page.stat, "源文件已变化，请重新扫描");
        const file = path.join(dir, page.name);
        fs.copyFileSync(page.file, file, fs.constants.COPYFILE_EXCL);
        check(
          checksum(file) === checksum(page.file) &&
            fileStamp(page.file) === page.stat,
          "复制校验失败，请检查下载状态",
        );
        progress.bytes += page.size;
        if (Date.now() - last > 250) {
          report("copy", progress);
          last = Date.now();
        }
      }
    }
    report("verify", progress);
    recheck();
    if (!plan.exists) {
      check(!fs.existsSync(plan.dest), "目标目录已出现，请重新扫描");
      fs.renameSync(staging, plan.dest);
    } else {
      directory(plan.dest);
      const original = path.join(plan.dest, ORIGINAL);
      directory(original);
      for (const chapter of plan.pending) {
        const dest = path.join(original, chapter.name);
        check(!fs.existsSync(dest), "目标章节已出现，请重新扫描");
        fs.renameSync(path.join(container, chapter.name), dest);
      }
    }
  } finally {
    // 仅清理本次在目标盘创建的临时目录。已落盘的完整章节留给下次核对。
    if (fs.existsSync(staging) && directory(staging) === real)
      fs.rmSync(staging, { recursive: true });
  }
}

export async function importSelected(
  input: ImportRequest,
  report: Report,
): Promise<SelectedImport> {
  return withImportLock("write", async (sqlite) => {
    const progress = {
      current: 0,
      total: input.selected.length,
      bytes: 0,
      totalBytes: 0,
    };
    report("scan", progress);
    const { paths } = candidates(input);
    const inspect = inspectLibrary(sqlite);
    const plans = input.selected.map(({ id, stamp }) => {
      const dir = paths.find((p) => digest(p) === id);
      check(dir, "目录已变化，请重新扫描");
      const plan = inspect(dir);
      check(
        plan.item.stamp === stamp &&
          !["blocked", "same"].includes(plan.item.status),
        "预览已失效，请重新扫描",
      );
      progress.totalBytes += plan.item.copyBytes;
      return plan;
    });
    const keys = plans.map((p) => bookKey(p.item.name));
    check(
      new Set(keys).size === keys.length &&
        new Set(plans.map((p) => p.item.name.toLowerCase())).size ===
          plans.length,
      "所选漫画存在重名",
    );
    const items: SelectedImport["items"] = [];
    for (const plan of plans) {
      progress.current++;
      const result = { name: plan.item.name, ok: false, copied: 0, reason: "" };
      const recheck = () => {
        resolveSource(input.trail);
        check(
          inspectLibrary(sqlite)(plan.dir).item.stamp === plan.item.stamp,
          "导入预览已变化，请重新扫描",
        );
      };
      try {
        recheck();
        report("copy", progress);
        publish(plan, report, progress, recheck);
        result.copied = plan.item.copyBytes;
        report("import", progress);
        directory(plan.dest);
        const book = scanBook(plan.dest);
        check(book, "目标目录异常，请检查后重新扫描");
        // 重新扫描本书全部章节，插入早期章节也能保留旧 ID 并修正封面和顺序。
        await indexSelectedBook(sqlite, book, config.library);
        result.ok = true;
      } catch (error) {
        result.reason =
          error instanceof ImportIssue
            ? error.message
            : "复制或入库失败，请检查空间、权限与目录，重新扫描后补录";
      }
      items.push(result);
    }
    return { ...location(input), items };
  });
}
