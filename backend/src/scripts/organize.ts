import { parseArgs } from "node:util";
import { organize } from "../services/maintenance/organize.ts";
import { logFailure } from "../utils/failure-log.ts";
import { localLog } from "../utils/local-log.ts";
function main() {
  const { values, tokens } = parseArgs({
    tokens: true,
    options: {
      root: { type: "string" },
      comic: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  for (const name of ["root", "comic"]) {
    if (
      tokens.filter((token) => token.kind === "option" && token.name === name)
        .length > 1
    )
      throw new Error(`--${name} 不能重复提供`);
  }
  if (values.help) {
    console.log(
      "用法: comics:organize [--root <漫画库> | --comic <漫画目录>] [--dry-run]\n默认使用 COMIC_ROOT；章节迁入 original，漫画根散图迁入 original/默认。不会同步数据库。",
    );
    return;
  }
  if (values.root !== undefined && values.comic !== undefined)
    throw new Error("--root 与 --comic 不能同时使用");
  const prefix = values["dry-run"] ? "[预览] " : "";
  const { directories, issues } = organize(
    { comic: values.comic, root: values.root, dryRun: values["dry-run"] },
    (event) => {
      if (event.action === "conflict")
        console.warn("目录冲突，保留原件: " + event.source);
      if (event.action === "move")
        console.log(prefix + "迁入: " + event.source + " → " + event.target);
      if (event.action === "group-images")
        console.log(
          prefix + "散图归章: " + event.target + " (" + event.count + " 张)",
        );
    },
  );
  console.log(
    `${values["dry-run"] ? "预览" : "整理"}完成: ${directories} 个漫画目录，${issues} 项冲突或错误`,
  );
  if (issues) process.exitCode = 1;
}

if (import.meta.main) {
  try {
    main();
  } catch (err) {
    process.exitCode = 1;
    logFailure("maintenance.organize", err);
    try {
      console.error(
        "整理失败，请核对参数、目录权限、冲突及本地维护锁；详见安全错误日志与 docs/commands.md",
      );
    } catch {
      // 输出故障不能改变失败状态或阻止日志收尾。
    }
  }
  if (process.exitCode === 1)
    void localLog.flush().finally(() => process.exit(1));
}
