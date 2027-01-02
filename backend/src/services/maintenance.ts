import { recordClear } from "./dashboard.ts";
import {
  allocateReport,
  reportAvailable,
  expireReport,
  finishReport,
} from "./maintenance/report.ts";
import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  maintenanceMessage,
  type MaintenanceInput,
  type WorkerMaintenanceInput,
} from "../contracts/maintenance-input.ts";
import { ServiceError } from "./service-error.ts";
import { beginMaintenanceCache, disableProjectCache } from "../db/cache.ts";

import type {
  MaintenanceJob,
  MaintenanceSummary,
} from "../contracts/maintenance.ts";
import {
  maintenanceJobSchema,
  maintenanceResultSchemas,
  missingPreviewSchema,
} from "../contracts/maintenance-result.ts";
import { importPreviewSchema } from "../contracts/comic-import.ts";

type Job = Pick<MaintenanceJob, "id" | "status" | "startedAt"> &
  Partial<Omit<MaintenanceJob, "operation" | "result">> & {
    operation: MaintenanceInput["operation"];
    result?: NonNullable<MaintenanceJob["result"]>;
  };
const jobs = new Map<string, Job>();
let active: ChildProcess | undefined;
let activeDone: Promise<void> | undefined;
let terminateActive: (() => void) | undefined;
let stopping = false;

// 摘要只从已校验的最终结果计算。扫描数、当前序号和文件数都不能推断部分提交量。
function serializeJob(job: Job) {
  const data = maintenanceJobSchema.parse(job);
  if (data.status !== "succeeded" && data.status !== "failed") return data;
  if (
    (data.operation === "import-selected" ||
      data.operation === "apply-review") &&
    data.result
  ) {
    const { items } = data.result;
    const succeeded = items.filter((item) => item.ok).length;
    data.counts = { succeeded, failed: items.length - succeeded };
  } else if (
    data.operation === "sync" &&
    data.result?.database === "completed" &&
    data.result.scannedComics !== null
  ) {
    data.counts = { succeeded: data.result.scannedComics, failed: 0 };
  }
  return data;
}

export function listMaintenanceJobs(): MaintenanceSummary[] {
  return [...jobs.values()].reverse().map((job) => {
    const summary: MaintenanceSummary & { result?: MaintenanceJob["result"] } =
      serializeJob(job);
    delete summary.result;
    return summary;
  });
}
export function getMaintenanceJob(id: string) {
  const job = jobs.get(id);
  if (!job)
    throw new ServiceError(
      "not_found",
      "任务不存在或已随服务重启失效，请重新预览",
    );
  return serializeJob(job);
}
export function startMaintenance(
  input: MaintenanceInput,
  selectedDirectory?: string,
) {
  if (stopping || active)
    throw new ServiceError(
      "conflict",
      "已有维护任务运行、正在收尾或服务正在停止，请稍后再试",
    );
  let workerInput: WorkerMaintenanceInput;
  if (
    input.operation === "review" ||
    input.operation === "database" ||
    input.operation === "clear-cache"
  )
    workerInput = input;
  else if (input.operation === "apply-review") {
    const source = jobs.get(input.previewId);
    const preview = source && maintenanceJobSchema.parse(source);
    if (
      !preview ||
      preview.operation !== "review" ||
      preview.status !== "succeeded" ||
      !preview.result?.stamp ||
      !reportAvailable(preview.id)
    )
      throw new ServiceError("conflict", "预览无效或已使用，请重新核对");
    workerInput = {
      operation: "apply-review",
      scope: preview.result.scope,
      stamp: preview.result.stamp,
    };
  } else if (input.operation === "sync") {
    const preview = jobs.get(input.previewId);
    if (
      !preview ||
      preview.operation !== "preview-missing" ||
      preview.status !== "succeeded"
    )
      throw new ServiceError(
        "conflict",
        "请先完成本服务实例的缺失预览，再确认同步",
      );
    const parsedPreview = missingPreviewSchema.safeParse(preview.result);
    const guard = parsedPreview.success
      ? parsedPreview.data.missingGuard
      : undefined;
    const confirmation = parsedPreview.success
      ? parsedPreview.data.confirmation
      : undefined;
    if (
      guard?.blocked !== false ||
      typeof confirmation !== "string" ||
      !/^[a-f0-9]{64}$/.test(confirmation)
    )
      throw new ServiceError(
        "conflict",
        "缺失预览超过数量保护或结果无效，不能执行同步",
      );
    if (
      !parsedPreview.success ||
      !parsedPreview.data.fingerprint ||
      !reportAvailable(input.previewId)
    )
      throw new ServiceError("conflict", "差异报告已过期，请重新预览");
    workerInput = {
      operation: "sync",
      confirmation,
      fingerprint: parsedPreview.data.fingerprint,
    };
  } else if (input.operation === "import-selected") {
    const preview = jobs.get(input.previewId);
    const data = importPreviewSchema.safeParse(preview?.result);
    const reject = () =>
      new ServiceError("conflict", "请选择有效预览中的可导入漫画，或重新扫描");
    if (
      preview?.operation !== "preview-import" ||
      preview.status !== "succeeded" ||
      !data.success ||
      new Set(input.selected).size !== input.selected.length
    )
      throw reject();
    const { mode, trail, offset, items } = data.data;
    const selected = input.selected.map((id) => {
      const item = items.find((i) => i.id === id);
      if (!item || item.status === "blocked" || item.status === "same")
        throw reject();
      return { id, stamp: item.stamp };
    });
    workerInput = {
      operation: "import-selected",
      mode,
      trail,
      offset,
      selected,
    };
  } else if (input.operation === "preview-import") workerInput = input;
  else workerInput = { operation: input.operation };
  const clearing = input.operation === "clear-cache";
  const writes =
    clearing ||
    input.operation === "sync" ||
    input.operation === "apply-review" ||
    input.operation === "fix-chapter-order" ||
    input.operation === "import-selected";
  const job: Job = {
    id: randomUUID(),
    operation: input.operation,
    status: "running",
    startedAt: new Date().toISOString(),
    stage: "starting",
  };
  const source = import.meta.filename.endsWith(".ts");
  const worker = path.join(
    import.meta.dirname,
    `../scripts/maintenance-worker.${source ? "ts" : "js"}`,
  );
  const child = fork(worker, [], {
    cwd: path.resolve(import.meta.dirname, "../.."),
    execArgv: ["--max-old-space-size=512"],
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    windowsHide: true,
    env: {
      ...process.env,
      COMIC_JOB_REPORT:
        input.operation === "review" ||
        input.operation === "preview-organize" ||
        input.operation === "library-health" ||
        input.operation === "preview-missing"
          ? allocateReport(job.id)
          : undefined,
      // 桌面授权只覆盖这一次子进程的来源，不改服务环境和配置文件。
      ...(selectedDirectory
        ? { COMIC_IMPORT_ROOTS: JSON.stringify([selectedDirectory]) }
        : {}),
      // node --watch 的模块上报也走 IPC，不能混入维护任务的消息通道。
      WATCH_REPORT_DEPENDENCIES: undefined,
      COMIC_LOG_DIR: path.join(
        process.env.COMIC_LOG_DIR ||
          path.resolve(import.meta.dirname, "../../logs"),
        "maintenance-worker",
      ),
    },
  });
  if (input.operation === "apply-review") expireReport(input.previewId);
  active = child;
  // worker必须收到IPC才执行；先暂停主进程缓存，再发送写操作。
  const finishCache = writes
    ? beginMaintenanceCache(clearing ? "memory" : "project")
    : undefined;
  if (writes) job.mainCache = "paused";
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  activeDone = done;
  jobs.set(job.id, job);
  while (jobs.size > 20) {
    const first = jobs.keys().next().value!;
    expireReport(first);
    jobs.delete(first);
  }
  let result: Job["result"];
  let failed = false;
  let interrupted = false;
  let closed = false;
  let resultOk = false;
  const interrupt = () => {
    if (closed) return;
    failed = true;
    interrupted = true;
    job.status = "interrupted";
    job.terminationPending = true;
    job.message =
      "已请求终止维护，尚未确认进程退出；暂不能启动新任务，已提交更新不会自动回滚";
    try {
      child.kill("SIGKILL");
    } catch {
      /* 等待close确认，不提前释放槽位。 */
    }
  };
  terminateActive = interrupt;
  const deadline = setTimeout(interrupt, 30 * 60_000);
  deadline.unref();
  child.on("message", (message: unknown) => {
    if (result || failed) return;
    const parsed = maintenanceMessage.safeParse(message);
    if (
      !parsed.success ||
      Buffer.byteLength(JSON.stringify(message)) > 256 * 1024 + 1024
    )
      return interrupt();
    if (parsed.data.type === "progress") {
      job.stage = parsed.data.stage;
      if (parsed.data.progress) job.progress = parsed.data.progress;
    } else if (parsed.data.type === "result") {
      const checkedResult = maintenanceResultSchemas[job.operation].safeParse(
        parsed.data.data,
      );
      if (!checkedResult.success) return interrupt();
      result = checkedResult.data;
      resultOk = parsed.data.ok;
    } else {
      failed = true;
      job.message = parsed.data.message;
    }
  });
  child.on("error", () => {
    failed = true;
    job.message = "维护进程启动或通信失败";
  });
  child.once("close", (code) => {
    closed = true;
    clearTimeout(deadline);
    delete job.terminationPending;
    const workerStage = job.stage;
    if (writes) {
      job.status = "finalizing";
      job.stage = "main-cache";
    }
    // 失败或被杀也可能已有提交；close后的缓存收尾仍占用同一槽位。
    void (async () => {
      try {
        if (finishCache) job.mainCache = await finishCache();
      } catch {
        disableProjectCache();
        job.mainCache = "disabled";
      } finally {
        job.stage = workerStage;
        if (result) job.result = result;
        if (interrupted) {
          job.status = "interrupted";
          job.message =
            "维护已中断，进程已退出；可能已有部分更新，请核对后再执行";
        } else if (!failed && code === 0 && result && resultOk)
          job.status = "succeeded";
        else {
          job.status = result || failed ? "failed" : "interrupted";
          job.message ??=
            result && "message" in result && typeof result.message === "string"
              ? result.message
              : "维护未成功完成，可能已有部分更新，请核对结果";
        }
        finishReport(job.id, job.status === "succeeded");
        job.completedAt = new Date().toISOString();
        if (clearing) {
          if (job.mainCache === "disabled") {
            if (job.status === "succeeded") job.status = "failed";
            job.message =
              "主服务已停用缓存，请检查数据库和日志，排除故障后重启服务";
          }
          recordClear(
            job.completedAt,
            job.status === "succeeded"
              ? "cleared"
              : job.mainCache === "disabled"
                ? "disabled"
                : "failed",
          );
        }
        if (active === child) {
          active = undefined;
          activeDone = undefined;
          terminateActive = undefined;
        }
        resolveDone();
      }
    })();
  });
  try {
    child.send(workerInput, (error) => {
      if (error) interrupt();
    });
  } catch {
    interrupt();
  }
  return serializeJob(job);
}

export function forceStopMaintenance() {
  stopping = true;
  terminateActive?.();
}
export async function stopMaintenance() {
  stopping = true;
  for (const id of jobs.keys()) if (jobs.get(id)?.completedAt) expireReport(id);
  const done = activeDone;
  if (!done) return;
  forceStopMaintenance();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      done,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("维护进程或缓存收尾未确认完成")),
          5000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
/** 浏览器上传任务复用维护槽位和停机、缓存屏障。 */
export function startUploadWorker(
  id: string,
  identity: string,
  signature: string,
  onMessage: (msg: unknown) => void,
  complete: (ok: boolean) => void,
) {
  if (stopping || active) return false;
  const file = path.join(
    import.meta.dirname,
    "../scripts/upload-worker." +
      (import.meta.filename.endsWith(".ts") ? "ts" : "js"),
  );
  const child = fork(file, [], {
    execArgv: ["--max-old-space-size=512"],
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    windowsHide: true,
    env: { ...process.env, WATCH_REPORT_DEPENDENCIES: undefined },
  });
  const finish = beginMaintenanceCache();
  active = child;
  terminateActive = () => {
    if (child.connected) child.send("stop", () => {});
  };
  let failed = false;
  child.on("error", () => {
    failed = true;
  });
  child.on("message", onMessage);
  activeDone = new Promise<void>((resolve) => {
    child.once("close", (code) => {
      void finish()
        .catch(() => disableProjectCache())
        .finally(() => {
          active = undefined;
          activeDone = undefined;
          terminateActive = undefined;
          resolve();
          complete(!failed && code === 0);
        });
    });
  });
  child.send({ id, identity, signature });
  return terminateActive;
}
