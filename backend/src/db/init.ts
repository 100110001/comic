import "../load-env.ts";
import { initializeStorage } from "./storage.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";

if (import.meta.main) {
  try {
    if (process.argv.length > 2) throw new Error("db:init 不接受参数");
    initializeStorage();
    console.log("SQLite 已初始化并通过完整性检查");
  } catch (error) {
    process.exitCode = 1;
    logFailure("db.initialize", error);
    try {
      console.error("初始化失败，请检查只读设置、维护锁、数据库路径及版本");
    } catch {
      // 日志通道失败不能改变退出状态。
    }
    void localLog.flush().finally(() => process.exit(1));
  }
}
