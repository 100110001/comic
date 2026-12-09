import { scan, saveScan } from "./scan";
import { syncComics } from "./seed";
import { clearCache } from "./clear-cache";
import { config } from "../config";

async function main() {
  if (process.argv.length > 2)
    throw new Error("用法: comics:sync（不接受参数）");
  await syncComics(scan, config.comicRoot, async (comics) => {
    saveScan(comics);
    await clearCache(true);
  });
}

void main().catch((err) => {
  console.error("同步失败:", err);
  process.exitCode = 1;
});
