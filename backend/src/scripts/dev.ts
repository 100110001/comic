import { spawn } from "node:child_process";

// Windows 下依赖目录的变化也会触发默认监听，导致正在进行的维护任务中断。
// Linux 不保证支持 --watch-path，保留原来的模块监听。
const watch = process.platform === "win32" ? "--watch-path=src" : "--watch";
const watcher = spawn(
  process.execPath,
  [watch, "--watch-preserve-output", "src/server.ts", ...process.argv.slice(2)],
  { stdio: "inherit" },
);

// Windows 控制台会向进程组发送中断，避免用 kill 强制结束正在收尾的进程。
if (process.platform !== "win32") {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => watcher.kill(signal));
  }
}
watcher.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1);
});
