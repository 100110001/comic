import { renameComic } from "../services/maintenance/rename-comic.ts";
if (import.meta.main) {
  const args = process.argv.slice(2);
  if (
    !/^[1-9]\d{0,9}$/.test(args[0] ?? "") ||
    !(
      args.length === 1 ||
      args.length === 2 ||
      (args.length === 4 &&
        args[2] === "--confirm" &&
        /^[a-f0-9]{64}$/.test(args[3]!))
    )
  )
    throw Error("用法：comics:rename 漫画ID [新目录名 [--confirm 校验码]]");
  renameComic(Number(args[0]), args[1], args[3])
    .then((result) => {
      if (result.kind === "applied") {
        console.log("已保留原 ID 完成改名");
        if (result.cache === "skipped")
          console.warn("缓存清理已跳过，请检查 SQLite 写权限和数据库状态");
      } else console.log(JSON.stringify(result.data));
    })
    .catch((error) => {
      console.error(
        "请核对改名预览与数据库状态",
        error instanceof Error && !("code" in error)
          ? error.message
          : "读取或写入失败",
      );
      process.exitCode = 1;
    });
}
