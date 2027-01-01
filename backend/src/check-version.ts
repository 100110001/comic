import "./load-env.ts";
import { checkBackendVersion } from "./utils/backend-version.ts";

// 必须在加载数据库、缓存和后台任务之前检查。
try {
  const notice = checkBackendVersion();
  if (notice) console.warn(notice);
} catch (error) {
  console.error("[Version]", (error as Error).message);
  process.exit(1);
}
