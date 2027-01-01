import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

/** 同一项目目录的协作维护互斥；异常退出的残留锁只能人工核对后移除。 */
export function acquireLocalMaintenanceLock(): () => void {
  const directory = path.resolve(
    process.env.COMIC_MAINTENANCE_LOCK_DIR ||
      path.join(import.meta.dirname, "../../data"),
  );
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, "maintenance.lock");
  const owner = JSON.stringify({ pid: process.pid, token: randomUUID() });
  let fd: number;
  try {
    fd = fs.openSync(file, "wx");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw new Error(
        "已有本地维护任务或残留维护锁，请确认任务退出后人工核对 maintenance.lock；不会自动抢锁",
        { cause: error },
      );
    throw error;
  }
  try {
    fs.writeFileSync(fd, owner);
  } finally {
    fs.closeSync(fd);
  }
  return () => {
    if (fs.readFileSync(file, "utf8") !== owner)
      throw new Error("本地维护锁所有者已变化，未删除锁文件");
    fs.unlinkSync(file);
  };
}
