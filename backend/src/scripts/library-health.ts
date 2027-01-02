import { libraryHealth } from "../services/maintenance/library-health.ts";
if (import.meta.main) {
  if (process.argv.length !== 2) throw Error("书库检查不接受参数");
  libraryHealth()
    .then((data) => console.log(JSON.stringify(data)))
    .catch(() => {
      console.error("书库检查失败，请核对目录、维护锁及数据库");
      process.exitCode = 1;
    });
}
