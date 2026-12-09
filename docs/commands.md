# 项目命令速查

## Claude Code 聊天命令

在本仓库中启动 Claude Code，然后在聊天输入框输入以下命令；不要在 PowerShell
中直接输入斜杠命令。

| 命令 | 用途 | 定义位置 |
| --- | --- | --- |
| `/br-define <需求>` | 定义问题、范围与预期结果 | `.claude/skills/br-define/SKILL.md` |
| `/br-plan <需求或定义路径>` | 制定实施计划及规范影响 | `.claude/skills/br-plan/SKILL.md` |
| `/br-work <计划路径>` | 按计划实施变更并创建 PR | `.claude/skills/br-work/SKILL.md` |
| `/br-reaper <变更目录>` | 将已完成变更收割到规范并清理过程文档 | `.claude/skills/br-reaper/SKILL.md` |
| `/release <X.Y.Z> <更新说明>` | 同步发布文件、创建发版 PR，等待用户合并 | `.claude/commands/release.md` |
| `/release publish <X.Y.Z>` | 确认发版 PR 已合并后推送标签，触发 CI 发布 | 同上 |

四个 `br-*` 技能和 `.claude/spec-conventions.md` 从上游同步，不原地修改。
执行时以 `AGENTS.md` 的仓库偏好为准：从 `master` 创建 `codex/<slug>`，同一变更
在同一分支完成，PR 由用户自行合并。

例如准备下一版本（版本号按实际情况替换）：

```text
/release 1.0.6 优化阅读体验，修复搜索问题
```

合并该命令创建的 PR 后，再运行：

```text
/release publish 1.0.6
```

单独输入 `/release` 会先询问版本号。新增命令若未显示，重新打开本项目的
Claude Code 会话后再输入 `/` 查看命令列表。

## Flutter 终端命令

以下命令均从 `app/` 执行。CI 固定 Flutter **3.38.9**，依赖以 `pubspec.lock` 为准。

| 命令 | 用途 |
| --- | --- |
| `flutter pub get` | 按锁定文件恢复依赖 |
| `dart format --output=none --set-exit-if-changed lib/ test/` | 只检查格式，格式不符时失败；CI 门禁 |
| `flutter analyze` | 静态分析与 `flutter_lints` 校验，CI 门禁 |
| `flutter test` | 执行测试，变更完成门禁 |
| `flutter run -d windows` | 运行 Windows 应用 |
| `flutter run -d chrome` | 运行 Web 开发版本 |
| `flutter devices` | 列出设备，随后可用 `flutter run -d <设备 ID>` |
| `flutter doctor` | 检查开发环境 |
| `dart format lib/ test/` | 格式化应用与测试代码 |
| `flutter pub outdated` | 查看可升级依赖 |
| `flutter pub upgrade` | 升级约束范围内的依赖并更新锁定文件 |
| `flutter pub upgrade <包名>` | 升级指定依赖 |
| `flutter build windows --release` | 构建 Windows 应用 |
| `flutter build apk --release` | 构建 Android APK |
| `ISCC installer.iss` | 构建 Windows 安装器，需先构建 Windows 应用 |
| `flutter build web` | 构建 Web 静态资源 |
| `flutter pub run msix:create` | 构建 MSIX，需先构建 Windows 应用；版本另见 `pubspec.yaml` 的 `msix_config` |

运行中的 Flutter 终端可按 `r` 热重载、`R` 热重启。

若终端停留在仓库根目录，可以使用以下 PowerShell 写法。Flutter 和 Dart 命令
仍在 `app/` 内执行，避免遗漏 `app/` 前缀：

```powershell
Push-Location app
dart format lib/ test/
Pop-Location
```

只校验、不修改文件：

```powershell
Push-Location app
dart format --output=none --set-exit-if-changed lib/ test/
flutter analyze
flutter test
Pop-Location
```

任一校验返回非零退出码时应先修复问题，再提交。

## 后端终端命令

以下命令均从 `backend/` 执行。CI 使用 Node.js **24.11.1** 和 pnpm **10.24.0**，
通过 `pnpm install --frozen-lockfile` 恢复依赖，分别运行 `pnpm run lint` 与 `pnpm run test` 完成后端门禁。

首次开发执行 `pnpm install` 安装依赖。下表按 `package.json` 的 `scripts` 顺序列出，每个入口只出现一次。

| 命令 | 用途及实际影响 |
| --- | --- |
| `npm run dev` | 启动 nodemon 热重载开发服务，不自动清理端口；监听失败时服务子进程非零退出 |
| `npm run stop` | 手动强制终止 Windows 配置端口上的监听进程，不核实进程身份；其他平台提示跳过 |
| `npm run build` | 编译 TypeScript 到 `dist/` |
| `npm run start` | 运行已编译的 `dist/server.js`，需先构建 |
| `npm run lint` | 只执行格式、ESLint 和类型检查；不生成 dist、不运行测试、不操作漫画数据；CI 门禁 |
| `npm run fix` | 先自动修复 lint，再格式化 src 下的 TypeScript 文件；lint 仍有错误或警告时返回失败并停止后续格式化 |
| `npm run test` | 先构建生成 dist，再运行测试；使用临时目录中的测试文件，可启动本机临时 HTTP 服务，不扫描真实漫画库或连接业务数据库；CI 门禁 |
| `npm run setup` | 初始化数据库、扫描并增量导入漫画、可选清理项目 Redis 缓存；保留已有 ID |
| `npm run setup:waifu2x` | 重新下载与更新 Windows 超分引擎，日常启动不需要执行 |
| `npm run db:init` | 初始化数据库并补齐既有表约束；需要 MySQL |
| `npm run comics:sync` | 扫描漫画目录、增量导入本次结果、可选清缓存；用于已有数据库的日常更新 |
| `npm run comics:organize` | 先展开 original，再将无子目录漫画的根图片归入第1話；不更新数据库 |
| `npm run comics:fix-chapter-order` | 不重扫磁盘，修复数据库章节排序和封面，再可选清缓存 |
| `npm run cache:clear` | 清理本项目 Redis 缓存；Redis 不可用时失败；加 `-- --optional` 可在不可用时跳过 |

`comics:organize` 的参数示例（同一个命令，不是额外入口）：

```powershell
# 预览配置的漫画库，不修改文件
npm run comics:organize -- --dry-run

# 预览单个漫画
npm run comics:organize -- --comic "<漫画目录>" --dry-run

# 预览指定漫画库；--root 与 --comic 互斥
npm run comics:organize -- --root "<漫画库>" --dry-run
```

去掉 `--dry-run` 即实际执行整理。

维护命令按 `db:*`、`comics:*`、`cache:*` 分组，各入口直接执行对应脚本，不保留旧名称别名。
`setup` 组合 `db:init` 与 `comics:sync`；同步内部依次扫描、导入和可选清缓存，必需阶段失败即停止。
同步使用本次扫描结果，`data/scan.json` 仅保留供检查，不作为下一次同步的输入。
目录整理遇到同名目标不覆盖，保留冲突项和未清空的 original，报告非零退出状态；
单个漫画出错后继续处理其余漫画，已完成的移动不回滚。含直接符号链接的漫画跳过并报错，
不跟随库内的链接目录；已有子目录或第1話同名目标时不归章。

目录整理命令直接移动磁盘文件；执行前确认 `backend/.env` 中的漫画目录及数据备份，
整理后运行 `npm run comics:sync` 同步数据库。导入不删除旧章节或旧图片索引，
已导入的漫画改路径后仍可能需要人工核对旧索引。

启动不隐式执行 stop，不自动结束占用进程或切换端口。只有实际监听成功后才打印
启动成功；端口占用会报告端口和 EADDRINUSE，请确认占用者后手动停止旧服务，
或修改 PORT 后重试。其他监听错误也报告错误码和系统调用信息，并以失败状态退出。
启动失败先断开 Redis 并销毁数据库连接池，清理最多等待 5 秒后以状态码 1 退出。
`npm run dev` 的服务子进程失败后，nodemon 可能仍停留在等待代码变更状态；
监视器存活不代表后端已启动。`npm run start` 则直接返回服务进程的失败状态。

`npm run stop` 只在手动执行时生效：Windows 精确匹配本地 TCP 监听端口并使用
`taskkill /F` 强制结束进程，查询或结束失败时返回失败；它可能终止非本项目进程，
执行前须确认占用者。其他平台提示跳过并成功返回，需自行停止旧服务；脚本历史输出
中的“自动端口清理”不表示 dev 会调用它。

### 正常停机与平台边界

后端收到 SIGINT/SIGTERM（Windows 另支持 SIGBREAK）后，先停止新连接与新超分提交，
取消尚未运行的超分队列；已接收的 HTTP 请求和活动超分任务最多等待 10 秒。
已有连接上晚到的新请求收到标准结构的 503，不进入业务处理。随后断开 Redis、销毁
数据库连接池，连接与任务收尾最多再等待 5 秒。正常完成退出 0，超时或清理失败退出 1。
重复信号不重复清理；超分已发布缓存保留，停机不会调用清空缓存命令。

| 入口 | 行为与验证范围 |
| --- | --- |
| 直接运行 `node dist/server.js` / `npm run start` | Node 收到受支持的信号时进入上述流程；生产监督器须给出至少 15 秒收尾预算并留调度余量。实际监督器及 npm 包装层的信号转发尚未实测 |
| Windows 终端 Ctrl+C / Ctrl+Break | Node 文档对应 SIGINT/SIGBREAK；本机工具 PTY 未交付 Ctrl+C，不能把它记为终端验收通过 |
| Windows `npm run dev` 的默认重启 | 已安装 nodemon 3.1.14 源码的默认 SIGUSR2 路径调用 `taskkill /T /F` 结束其子进程树，不能保证执行本流程；本次未改变监视器或运行真实 dev 服务 |
| 非 Windows nodemon 重启 | 服务接收 SIGUSR2，成功收尾后重新以该信号退出；nodemon 还会向子进程树发信号，活动推理不保证完成。本机未做非 Windows 实测 |
| 手动 `npm run stop` 或外部强杀 | 仍为强制终止，不能保证异步清理；不是本节的正常停机入口 |

一次性隔离检查通过：退出处理路径、慢请求完成、晚到请求拒绝、重复信号、初始化中
退出、10 秒工作截止、5 秒清理截止，以及受控推理子进程取消与缓存保留。使用替身触发
信号处理路径不等于操作系统实际信号交付；没有连接真实 MySQL/Redis 或启动 GPU 引擎。
终端信号与 Windows `process.kill()` 的区别见 [Node 信号文档](https://nodejs.org/download/release/v24.11.0/docs/api/process.html#signal-events)；
关闭监听与强制关闭连接的语义见 [Node HTTP 文档](https://nodejs.org/download/release/latest-v24.x/docs/api/http.html#serverclosecallback)。

代码检查使用 `npm run lint`，类型检查通过 tsc --noEmit 完成，任一步失败即停止。
测试独立使用 `npm run test`；不需要 MySQL、Redis 或真实漫画目录，日志中的漫画
整理操作针对临时测试文件。fix 会修改源码，不能自动修复的问题需按输出手动修正；
修复后仍须分别运行 lint 和 test。
`.gitattributes` 将 TypeScript 文件的检出换行固定为 LF，与 Prettier 保持一致。

## PowerShell 手动发版

从仓库根目录执行。脚本入口仍为 `scripts/release.ps1`；它会写发布文件、自动提交
并创建本地标签，运行前确保暂存区和已跟踪文件没有其他未提交修改。

```powershell
git fetch origin master
git switch -c codex/release-1.0.6 origin/master
Push-Location app
dart format --output=none --set-exit-if-changed lib/ test/
flutter analyze
flutter test
Pop-Location
Push-Location backend
npm run lint
npm run test
Pop-Location
# 版本号按实际情况替换，先按版本与更新规范汇总变更
.\scripts\release.ps1 -Version 1.0.6 -ChangeType patch -CompatibilityNotes "兼容旧客户端，无需提高最低版本" -Notes "本次更新内容"
git push -u origin codex/release-1.0.6
gh pr create --base master --title "发布 v1.0.6" --body "更新版本号及发布说明"
```

检查四个发布文件、提交和本地标签正确，并自行合并 PR 后，再执行：

```powershell
git push origin v1.0.6
```

GitHub Actions 的 `Release` 工作流将 `comic-setup.exe`、`app-release.apk` 和 `update.json`
上传到草稿 Release，重新下载核验后才发布并设为 latest。推送标签只是触发构建，
三个资产就绪且正式发布才算完成。失败草稿可重试，正式 Release 禁止覆盖。

现有标签构建失败时，将流程修复合并到 `master` 后手动重试，无需删除或重推标签：

```powershell
gh workflow run release.yml --ref master -f tag=v1.2.2
```

也可在 GitHub Actions 的 `Release` → `Run workflow` 中选择 `master`，填写 `tag`。
发布工具使用主分支版本，应用及发布文件固定使用原标签提交；上一版本从已正式发布的
稳定 Release 中按版本数值选择，不依赖标签祖先关系。已公布的目标或有更高正式版本时拒绝重试。

提高最低支持版本时增加对应平台参数及原因，不能自动跟随最新版本：

```powershell
.\scripts\release.ps1 -Version 1.0.7 -ChangeType patch -CompatibilityNotes "协议兼容，旧 Android 版本有严重缺陷" -Notes "修复严重缺陷" -AndroidMinimumVersion 1.0.7 -MinimumSupportReason "旧版存在严重缺陷，需要更新"
```
