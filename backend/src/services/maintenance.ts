import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  maintenanceMessage,
  type MaintenanceInput,
} from "../utils/maintenance-input";
import { ServiceError } from "./service-error";

interface Job {
  id: string;
  operation: MaintenanceInput["operation"];
  status: "running" | "succeeded" | "failed" | "interrupted";
  startedAt: string;
  completedAt?: string;
  result?: Record<string, unknown>;
  message?: string;
  terminationPending?: boolean;
}
const jobs = new Map<string, Job>();
let active: ChildProcess | undefined;
let terminateActive: (() => void) | undefined;
let stopping = false;

export function listMaintenanceJobs() {
  return [...jobs.values()].reverse().map((job) => {
    const summary = { ...job };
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
  return structuredClone(job);
}
export function startMaintenance(input: MaintenanceInput) {
  if (stopping || active)
    throw new ServiceError(
      "conflict",
      "已有预览任务运行或服务正在停止，请稍后再试",
    );
  const job: Job = {
    id: randomUUID(),
    operation: input.operation,
    status: "running",
    startedAt: new Date().toISOString(),
  };
  const source = __filename.endsWith(".ts");
  const worker = path.join(
    __dirname,
    `../scripts/maintenance-worker.${source ? "ts" : "js"}`,
  );
  const child = fork(worker, [], {
    cwd: path.resolve(__dirname, "../.."),
    execArgv: [
      "--max-old-space-size=512",
      ...(source ? ["-r", require.resolve("ts-node/register")] : []),
    ],
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    windowsHide: true,
    env: {
      ...process.env,
      COMIC_LOG_DIR: path.join(
        process.env.COMIC_LOG_DIR || path.resolve(__dirname, "../../logs"),
        "maintenance-worker",
      ),
    },
  });
  active = child;
  jobs.set(job.id, job);
  while (jobs.size > 20) jobs.delete(jobs.keys().next().value!);
  let result: Record<string, unknown> | undefined;
  let failed = false;
  let interrupted = false;
  const interrupt = () => {
    failed = true;
    interrupted = true;
    job.status = "interrupted";
    job.terminationPending = true;
    job.message = "已请求终止预览，尚未确认进程退出；暂不能启动新任务";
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
    if (parsed.data.type === "result") result = parsed.data.data;
    else {
      failed = true;
      job.message = parsed.data.message;
    }
  });
  child.on("error", () => {
    failed = true;
    job.message = "预览进程启动或通信失败";
  });
  child.once("close", (code) => {
    clearTimeout(deadline);
    if (active === child) {
      active = undefined;
      terminateActive = undefined;
    }
    job.completedAt = new Date().toISOString();
    delete job.terminationPending;
    if (interrupted) {
      job.status = "interrupted";
      job.message =
        "预览已中断或超过30分钟，进程已退出；请检查服务与目录后重新预览";
    } else if (!failed && code === 0 && result) {
      job.status = "succeeded";
      job.result = result;
    } else {
      job.status = result || failed ? "failed" : "interrupted";
      job.message ??= "预览进程未返回完整结果，请重新预览";
    }
  });
  child.send(input, (error) => {
    if (error) interrupt();
  });
  return structuredClone(job);
}

export function forceStopMaintenance() {
  stopping = true;
  terminateActive?.();
}
export async function stopMaintenance() {
  stopping = true;
  const child = active;
  if (!child) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("预览进程未确认退出")),
      3000,
    );
    child.once("close", () => {
      clearTimeout(timer);
      resolve();
    });
    forceStopMaintenance();
  });
}
