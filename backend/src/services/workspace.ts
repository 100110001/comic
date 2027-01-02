import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { config } from "../config.ts";
import { databaseIdentity } from "../utils/import-lock.ts";
import { getStorage } from "../db/storage.ts";
import { check, digest, ImportIssue } from "./import-source.ts";
import { checksum } from "./import-plan.ts";
import { startUploadWorker } from "./maintenance.ts";
import {
  atomic,
  space,
  store,
  createSpace,
  backupInfo,
  backupList,
  stamp,
  inspect,
  readPlan,
  validate,
  validateImage,
} from "./workspace-files.ts";
import { planSchema } from "../contracts/workbench.ts";
import type {
  TransferJob,
  UploadPlan,
  WorkCommand,
  WorkspaceData,
} from "../contracts/workbench.ts";

type RecordEntry = { job: TransferJob; identity: string; root: string };
let records: RecordEntry[] | undefined;
let halted = false;
let active:
  | { id: string; stop: () => void; request?: "pause" | "cancel" }
  | undefined;
const file = () => path.join(store(), "queue.json");
let retry: NodeJS.Timeout | undefined;
const unfinished = (j: TransferJob) =>
  !["failed", "completed", "cancelled"].includes(j.status);
function queue(): RecordEntry[] {
  if (!records) {
    const saved: RecordEntry[] = fs.existsSync(file())
      ? JSON.parse(fs.readFileSync(file(), "utf8"))
      : [];
    for (const { job } of saved)
      if (unfinished(job)) {
        halted = true;
        job.status = "paused";
        job.message = "服务已重启，核对后继续";
      }
    records = saved;
  }
  return records;
}
function persist() {
  atomic(file(), queue());
}
function cleanup(job: TransferJob) {
  // 只清理该任务已接收的数字文件，备份目录永不复用。
  const dir = space(job.id);
  if (fs.existsSync(path.join(dir, "backup.json"))) throw Error("不是上传目录");
  for (let i = 0; i < job.received; i++)
    fs.rmSync(path.join(dir, String(i)), { force: true });
}
const update = z
  .object({
    progress: z
      .object({
        verified: z.int(),
        chapter: z.string(),
        chapterIndex: z.int(),
        filename: z.string(),
        current: z.int(),
        pages: z.int(),
        message: z.string(),
      })
      .partial()
      .optional(),
    done: z.boolean().optional(),
    error: z.string().optional(),
    halt: z.boolean().optional(),
  })
  .strict();
function schedule() {
  if (halted || active) return;
  const item = queue().find((r) => unfinished(r.job));
  if (!item || item.job.status !== "waiting") return;
  const j = item.job;
  if (item.root !== config.library.root) {
    halted = true;
    j.status = "paused";
    j.message = "书库位置已变化";
    persist();
    return;
  }
  let done = false,
    critical = false,
    error = "";
  const stop = startUploadWorker(
    j.id,
    item.identity,
    j.signature,
    (msg) => {
      const parsed = update.safeParse(msg);
      if (!parsed.success) return;
      const m = parsed.data;
      if (m.progress) Object.assign(j, m.progress);
      if (m.error) {
        error = m.error;
        critical = !!m.halt;
      }
      if (m.done) {
        done = true;
        j.message = "缓存收尾";
      }
    },
    (ok) => {
      const request = active?.request;
      active = undefined;
      try {
        if (critical || !ok || (!done && !error && !request)) {
          halted = true;
          j.status = "paused";
          j.message = error || "进程中断，请先检查书库和维护锁";
        } else if (done) {
          j.status = "completed";
          j.message = "已入库";
        } else if (request) {
          j.status = request === "pause" ? "paused" : "cancelled";
          j.message = request === "pause" ? "已暂停" : "已取消";
        } else {
          j.status = "failed";
          j.message = error;
        }
        persist();
        if (j.status === "completed" || j.status === "cancelled") cleanup(j);
        if (!halted) schedule();
      } catch {
        halted = true;
        j.message = "队列保存或收尾失败，请检查存储";
      }
    },
  );
  if (!stop) {
    retry ??= setTimeout(() => {
      retry = undefined;
      schedule();
    }, 1500).unref();
    return;
  }
  active = { id: j.id, stop };
  j.status = "running";
  j.message = "复核目录";
  j.verified = 0;
  j.chapter = "";
  j.filename = "";
  j.current = 0;
  j.pages = 0;
  j.chapterIndex = 0;
  persist();
}
function enqueue(input: UploadPlan, backup?: string) {
  const plan = planSchema.parse(input);
  validate(plan);
  const identity = databaseIdentity(getStorage().sqlite);
  const signature = digest(plan);
  const current = queue().find(
    (r) => r.job.signature === signature && unfinished(r.job),
  );
  if (current) {
    check(
      current.identity === identity && current.root === config.library.root,
      "同名任务属于另一个书库",
    );
    return current.job;
  }
  const id = randomUUID(),
    dir = createSpace(id);
  atomic(path.join(dir, "plan.json"), plan);
  const files = plan.chapters.flatMap((c) => c.files);
  const bytes = files.reduce((n, f) => n + f.bytes, 0);
  const job: TransferJob = {
    id,
    name: plan.name,
    move: plan.move,
    signature,
    createdAt: new Date().toISOString(),
    status: "upload",
    bytes,
    uploaded: 0,
    count: files.length,
    received: 0,
    chapter: "",
    filename: "",
    current: 0,
    pages: 0,
    chapterIndex: 0,
    chapters: plan.chapters.length,
    verified: 0,
    message: "等待上传",
  };
  if (backup) {
    const from = space(backup);
    for (const [i, f] of files.entries()) {
      const src = path.join(from, String(i));
      check(
        fs.lstatSync(src).isFile() && checksum(src) === f.sha,
        "备份不完整",
      );
      fs.linkSync(src, path.join(dir, String(i)));
    }
    job.uploaded = bytes;
    job.received = job.count;
    job.status = "waiting";
    job.message = "等待恢复";
  }
  queue().push({ job, root: config.library.root, identity });
  persist();
  schedule();
  return job;
}
let cached:
  | {
      id: string;
      plan: UploadPlan;
      pages: UploadPlan["chapters"][number]["files"];
    }
  | undefined;
export function acceptFile(id: string, index: number, data: Buffer) {
  const j = queue().find((r) => r.job.id === id)?.job;
  check(
    j && j.status === "upload" && !halted && j.received === index,
    "上传顺序或任务状态已变化，请刷新队列",
  );
  if (cached?.id !== id) {
    const plan = readPlan(id);
    check(digest(plan) === j.signature, "任务清单已变化");
    cached = { id, plan, pages: plan.chapters.flatMap((c) => c.files) };
  }
  const expected = cached.pages[index]!;
  try {
    validateImage(data, expected);
    const dir = space(id),
      dest = path.join(dir, String(index));
    const tmp = dest + ".part";
    fs.rmSync(tmp, { force: true });
    fs.writeFileSync(tmp, data, { flag: "wx" });
    fs.renameSync(tmp, dest);
    j.received++;
    j.uploaded += data.length;
    j.filename = expected.name;
    let at = index;
    for (const [i, ch] of cached.plan.chapters.entries()) {
      if (at < ch.files.length) {
        j.chapter = ch.name;
        j.chapterIndex = i + 1;
        j.current = at + 1;
        j.pages = ch.files.length;
        break;
      }
      at -= ch.files.length;
    }
    j.message = "上传中";
    if (j.received === j.count) {
      j.status = "waiting";
      j.message = "等待入库";
      cached = undefined;
    }
    persist();
    schedule();
    return j;
  } catch (e) {
    if (e instanceof ImportIssue) {
      j.status = "failed";
      j.message = e.message;
    } else {
      halted = true;
      j.status = "paused";
      j.message = "写入暂存区失败，请检查磁盘空间和权限";
    }
    persist();
    schedule();
    throw e;
  }
}
function control(id: string, command: string) {
  const list = queue(),
    i = list.findIndex((r) => r.job.id === id),
    entry = list[i];
  check(entry, "任务不存在");
  const j = entry.job;
  check(unfinished(j) || j.status === "failed", "任务已经结束");
  if (active?.id === id) {
    check(command === "pause" || command === "cancel", "该任务正在运行");
    active.request = command;
    active.stop();
    j.message = "等待安全停止";
  } else if (command === "pause") {
    j.status = "paused";
    j.message = "已暂停";
  } else if (command === "cancel") {
    j.status = "cancelled";
    j.message = "已取消";
    persist();
    cleanup(j);
  } else if (command === "continue") {
    check(
      entry.identity === databaseIdentity(getStorage().sqlite) &&
        entry.root === config.library.root,
      "书库已切换，请重新预览",
    );
    halted = false;
    j.status = j.received === j.count ? "waiting" : "upload";
    j.message = j.status === "upload" ? "等待继续上传" : "等待入库";
  } else {
    const step = command === "up" ? -1 : 1;
    let k = i + step;
    while (list[k] && !unfinished(list[k]!.job)) k += step;
    check(
      list[k] && list[k]!.job.id !== active?.id && unfinished(j),
      "不能移动到该位置",
    );
    list[i] = list[k]!;
    list[k] = entry;
  }
  if (halted && !list.some((r) => unfinished(r.job))) halted = false;
  persist();
  schedule();
  return j;
}
export async function workspace(input: WorkCommand): Promise<WorkspaceData> {
  const result: WorkspaceData = {
    plan: null,
    jobs: null,
    backups: null,
    disk: null,
    job: null,
    image: null,
    halted: null,
  };
  switch (input.action) {
    case "manifest": {
      const record = queue().find((r) => r.job.id === input.id);
      check(
        record &&
          record.root === config.library.root &&
          record.identity === databaseIdentity(getStorage().sqlite),
        "任务或书库已变化",
      );
      result.plan = readPlan(input.id);
      check(digest(result.plan) === record.job.signature, "任务清单异常");
      break;
    }
    case "state":
      result.jobs = queue().map((r) => r.job);
      result.halted = halted;
      result.backups = backupList();
      break;
    case "inspect":
      result.disk = await inspect(input.name, input.marker);
      break;
    case "enqueue":
      result.job = enqueue(input.plan);
      break;
    case "control":
      result.job = control(input.id, input.command);
      break;
    case "delete":
      check(!active, "入库期间不能删除备份");
      for (const id of new Set(input.ids)) {
        backupInfo(id);
        fs.rmSync(space(id), { recursive: true });
      }
      break;
    case "backup":
    case "restore": {
      backupInfo(input.id);
      const plan = readPlan(input.id),
        chapter = plan.chapters[0]!;
      if (input.action === "restore") {
        chapter.replace = input.replace;
        result.job = enqueue(plan, input.id);
      } else if (input.index === undefined)
        result.disk = [
          {
            name: chapter.name,
            files: chapter.files,
            stamp: stamp(chapter.files),
          },
        ];
      else {
        const page = chapter.files[input.index];
        check(page, "找不到备份图片");
        const src = path.join(space(input.id), String(input.index));
        check(
          fs.lstatSync(src).isFile() && checksum(src) === page.sha,
          "备份内容异常",
        );
        result.image =
          "data:image/" +
          path
            .extname(page.name)
            .slice(1)
            .toLowerCase()
            .replace("jpg", "jpeg") +
          ";base64," +
          (await fs.promises.readFile(src)).toString("base64");
      }
      break;
    }
  }
  return result;
}
