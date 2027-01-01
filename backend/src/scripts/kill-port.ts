import { execFileSync } from "child_process";
import { config } from "../config.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";

export function listeningPids(output: string, port: number): number[] {
  const pids = new Set<number>();
  for (const line of output.split(/\r?\n/)) {
    const [protocol, local, , state, pidText] = line.trim().split(/\s+/);
    if (protocol !== "TCP" || state !== "LISTENING") continue;
    if (Number(local?.slice(local.lastIndexOf(":") + 1)) !== port) continue;
    const pid = Number(pidText);
    if (Number.isSafeInteger(pid) && pid > 0 && pid !== process.pid)
      pids.add(pid);
  }
  return [...pids];
}

function killPort(port: number) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(`端口无效: ${port}`);
  if (process.platform !== "win32") {
    console.log("当前平台跳过自动端口清理；如端口被占用，请手动停止旧服务");
    return;
  }
  const output = execFileSync("netstat", ["-ano"], {
    encoding: "utf8",
  });
  const pids = listeningPids(output, port);
  if (!pids.length) console.log(`端口 ${port} 没有监听进程`);
  for (const pid of pids) {
    console.log(`正在结束端口 ${port} 的监听进程 (pid ${pid})`);
    execFileSync("taskkill", ["/PID", String(pid), "/F"], { stdio: "inherit" });
  }
}

if (import.meta.main) {
  try {
    if (process.argv.length > 2) {
      process.exitCode = 1;
      console.error("用法: stop（不接受参数）");
    } else killPort(config.port);
  } catch (err) {
    process.exitCode = 1;
    logFailure("maintenance.stop", err);
    try {
      console.error("端口清理失败，请核对系统命令可用性及进程操作权限");
    } catch {
      // 日志输出失败不能改变失败退出状态。
    }
    void localLog.flush().finally(() => process.exit(1));
  }
}
