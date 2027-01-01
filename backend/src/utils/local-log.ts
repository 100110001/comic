import fs from "node:fs/promises";
import path from "node:path";

type Channel = "access" | "error";
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_BUFFER_BYTES = 1024 * 1024;
const MAX_RECORDS = 1024;
const MAX_LINE_BYTES = 16 * 1024;
const ARCHIVES = 3;

// 每个目录由一个进程写入；并行实例应使用不同的 COMIC_LOG_DIR。
export function createLocalLog(directory: string) {
  const queue: { channel: Channel; line: string; bytes: number }[] = [];
  let pendingBytes = 0;
  let pendingRecords = 0;
  let running: Promise<void> | undefined;
  let retryAt = 0;
  let lastWarning = 0;

  function warn() {
    if (Date.now() - lastWarning < 30_000) return;
    lastWarning = Date.now();
    try {
      console.error(
        "[Local Log] 本地日志不可写或缓冲已满，部分记录未保存；请检查日志目录权限、空间及磁盘状态。",
      );
    } catch {
      // 不能递归调用错误日志或影响业务。
    }
  }

  async function fileSize(filename: string): Promise<number> {
    try {
      const stat = await fs.lstat(filename);
      if (!stat.isFile() || stat.isSymbolicLink())
        throw new Error("非普通日志文件");
      return stat.size;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
      throw error;
    }
  }

  async function append(channel: Channel, line: string, bytes: number) {
    await fs.mkdir(directory, { recursive: true });
    const stat = await fs.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new Error("非普通日志目录");
    const filename = path.join(directory, `${channel}.log`);
    if ((await fileSize(filename)) + bytes > MAX_FILE_BYTES) {
      // 只操作固定文件名，不递归清理目录中的其他文件。
      for (let i = ARCHIVES; i >= 1; i--) {
        const source = i === 1 ? filename : `${filename}.${i - 1}`;
        const target = `${filename}.${i}`;
        await fileSize(target);
        await fileSize(source);
        await fs.rm(target, { force: true });
        try {
          await fs.rename(source, target);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
      }
    }
    await fs.appendFile(filename, line, { encoding: "utf8", mode: 0o600 });
  }

  async function drain() {
    while (queue.length) {
      const record = queue.shift()!;
      try {
        if (Date.now() >= retryAt) {
          await append(record.channel, record.line, record.bytes);
        }
      } catch {
        retryAt = Date.now() + 30_000;
        warn();
      } finally {
        pendingBytes -= record.bytes;
        pendingRecords--;
      }
    }
  }

  function write(channel: Channel, value: string): void {
    // 调用者只传已经脱敏的完整单行，不截断JSON或接受嵌入换行。
    const line = value.replace(/[\r\n]+$/, "") + "\n";
    const bytes = Buffer.byteLength(line);
    if (
      Date.now() < retryAt ||
      /[\r\n]/.test(line.slice(0, -1)) ||
      bytes > MAX_LINE_BYTES ||
      pendingRecords >= MAX_RECORDS ||
      pendingBytes + bytes > MAX_BUFFER_BYTES
    ) {
      warn();
      return;
    }
    queue.push({ channel, line, bytes });
    pendingBytes += bytes;
    pendingRecords++;
    start();
  }

  function start() {
    running ??= drain().finally(() => {
      running = undefined;
      if (queue.length) start();
    });
  }

  async function flush(timeoutMs = 1000): Promise<void> {
    if (!running) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        running,
        new Promise<void>((resolve) => {
          timer = setTimeout(
            () => {
              warn();
              resolve();
            },
            Math.min(1000, Math.max(0, timeoutMs)),
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  return { write, flush };
}

const entry = path
  .basename(process.argv[1] || "server")
  .replace(/\.(js|ts)$/, "");
const maintenance = new Set([
  "init",
  "scan",
  "organize",
  "sync",
  "preview-missing",
  "clear-cache",
  "fix-chapter-order",
  "kill-port",
]);
const defaultDirectory = maintenance.has(entry)
  ? path.join(import.meta.dirname, "../../logs/maintenance", entry)
  : path.join(import.meta.dirname, "../../logs");

let defaultLog: ReturnType<typeof createLocalLog> | undefined;
export const localLog = {
  write(channel: Channel, line: string): void {
    // 首次写入才解析，允许入口先加载 .env。
    defaultLog ??= createLocalLog(
      path.resolve(process.env.COMIC_LOG_DIR || defaultDirectory),
    );
    defaultLog.write(channel, line);
  },
  flush(timeoutMs = 1000): Promise<void> {
    return defaultLog?.flush(timeoutMs) ?? Promise.resolve();
  },
};
