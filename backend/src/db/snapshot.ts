import "../load-env.ts";
import { backupStorage, databasePath } from "./storage.ts";

async function main() {
  const [operation, ...args] = process.argv.slice(2);
  if (operation === "backup" && args.length === 1)
    await backupStorage(databasePath(), args[0]);
  else if (operation === "restore" && args.length === 2)
    await backupStorage(args[0], args[1]);
  else throw new Error("参数无效");
  console.log("已生成独立 SQLite 文件，完整性与外键检查通过");
}
void main().catch(() => {
  console.error(
    "请使用 db:backup <新文件> 或 db:restore <备份> <新文件>，核对路径与版本，不覆盖已有文件",
  );
  process.exitCode = 1;
});
