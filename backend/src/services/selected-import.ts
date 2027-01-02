import fs from "node:fs";
import path from "node:path";
import { config } from "../config.ts";
import { scanBook } from "./maintenance/scan.ts";
import { indexSelectedBook } from "./maintenance/seed.ts";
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

function location({ mode, trail, offset }: ImportLocation): ImportLocation {
  return { mode, trail, offset };
}
export async function previewImport(
  input: ImportLocation,
): Promise<ImportPreview> {
  const { label, paths, total, allPaths } = candidates(input);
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
    const duplicates = duplicateNames(allPaths);
    for (const item of items) {
      if (duplicates.has(item.name)) {
        item.status = "blocked";
        item.reason = "多个下载目录匹配同一本，请核对后单独选择";
      }
    }
    return { ...base, items, folders: [] };
  });
}

// 同一批来源的不同页也可能命中同一个目标。
function duplicateNames(paths: string[]) {
  const seen = new Map<string, string>();
  const duplicates = new Set<string>();
  for (const dir of paths) {
    const name = path.basename(dir);
    for (const key of ["book:" + bookKey(name), "path:" + name.toLowerCase()]) {
      const previous = seen.get(key);
      if (previous) {
        duplicates.add(previous);
        duplicates.add(name);
      } else seen.set(key, name);
    }
  }
  return duplicates;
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
  result: SelectedImport["items"][number],
) {
  if (!plan.pending.length) return;
  const root = config.library.root;
  const staging = fs.mkdtempSync(path.join(root, ".import-"));
  const owned = fs.lstatSync(staging, { bigint: true });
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
      result.copied = plan.item.copyBytes;
    } else {
      directory(plan.dest);
      const original = path.join(plan.dest, ORIGINAL);
      directory(original);
      for (const chapter of plan.pending) {
        const dest = path.join(original, chapter.name);
        check(!fs.existsSync(dest), "目标章节已出现，请重新扫描");
        fs.renameSync(path.join(container, chapter.name), dest);
        result.copied += chapter.files.reduce((sum, f) => sum + f.size, 0);
      }
    }
  } finally {
    // 仅清理本次在目标盘创建的临时目录。已落盘的完整章节留给下次核对。
    const current = fs.lstatSync(staging, {
      bigint: true,
      throwIfNoEntry: false,
    });
    if (
      current?.isDirectory() &&
      !current.isSymbolicLink() &&
      current.dev === owned.dev &&
      current.ino === owned.ino
    )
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
    const { paths, allPaths } = candidates(input);
    const duplicates = duplicateNames(allPaths);
    const inspect = inspectLibrary(sqlite);
    report("scan", progress);
    // 整批预检只保留确认信息。每本复制前再读取文件，避免在内存中积累整批页清单。
    const plans = input.selected.map(({ id, stamp }) => {
      const dir = paths.find((p) => digest(p) === id);
      check(dir, "目录已变化，请重新扫描");
      const plan = inspect(dir);
      check(
        !duplicates.has(plan.item.name) &&
          plan.item.stamp === stamp &&
          !["blocked", "same"].includes(plan.item.status),
        "预览已失效，请重新扫描",
      );
      progress.totalBytes += plan.item.copyBytes;
      return { dir, item: plan.item };
    });
    check(
      new Set(plans.map((p) => p.dir)).size === plans.length,
      "重复选择同一目录",
    );
    const items: SelectedImport["items"] = [];
    for (const { item, dir } of plans) {
      progress.current++;
      const result = { name: item.name, ok: false, copied: 0, reason: "" };
      const recheck = () => {
        resolveSource(input.trail);
        // 已在批次预检对同名章节做逐文件内容比对。此处复核文件身份、大小、时间和索引。
        const plan = inspectLibrary(sqlite)(dir, false);
        check(
          plan.item.status !== "blocked" && plan.item.stamp === item.stamp,
          "导入预览已变化，请重新扫描",
        );
        return plan;
      };
      try {
        const plan = recheck();
        report("copy", progress);
        publish(plan, report, progress, recheck, result);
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
