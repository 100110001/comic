import { logFailure } from "../../utils/failure-log.ts";
import { invalidateProjectCache } from "../../db/cache.ts";
export async function clearCache(
  optional = false,
): Promise<"cleared" | "skipped"> {
  try {
    await invalidateProjectCache();
    return "cleared";
  } catch (err) {
    logFailure("maintenance.clear-cache", err);
    if (!optional) throw err;
    return "skipped";
  }
}
