# 项目命令速查

[返回文档导航](README.md) · [首次运行](../Readme.md#快速开始) · [提交前检查](../Readme.md#检查与部署)

| 任务 | 直接跳转 |
| --- | --- |
| 开发与构建 | [后端](#后端终端命令) · [Flutter 阅读器](#flutter-终端命令) · [Web 管理端](#web-管理端) |
| 维护书库 | [初始化](#初始化数据库) · [缺失预览与同步](#缺失预览与同步) · [同步结果](#同步结果与历史) · [目录整理](#目录整理) · [维护锁](#本地维护互斥) |
| 排查服务 | [启动与端口](#启动与端口) · [健康检查](#存活与数据库就绪) · [停机](#正常停机与平台边界) · [异常退出](#进程级异常退出) · [请求与日志](#请求耗时与错误日志) · [参数校验](#参数校验与错误输入) |
| 协作与升级 | [Claude Code](#claude-code-聊天命令) · [版本检查](#改完代码后检查版本) · [手动发版](#powershell-手动发版) · [阅读进度升级](#阅读进度版本接口与升级) |

## 后端终端命令

以下命令均从 `backend/` 执行。CI 使用 Node.js **24.11.1** 和 pnpm **10.24.0**，
通过 `pnpm install --frozen-lockfile` 恢复依赖，分别运行 `pnpm run lint` 与 `pnpm run test` 完成后端门禁。

下表按 `package.json` 的 `scripts` 顺序列出，每个入口只出现一次。

| 命令 | 用途及实际影响 |
| --- | --- |
| `npm run dev` | 启动 nodemon 热重载开发服务，不自动清理端口；监听失败时服务子进程非零退出 |
| `npm run stop` | 手动强制终止 Windows 配置端口上的监听进程，不核实进程身份；其他平台提示跳过 |
| `npm run build` | 编译 TypeScript 到 `dist/` |
| `npm run start` | 运行已编译的 `dist/server.js`，需先构建 |
| `npm run lint` | 检查格式、ESLint、TypeScript 类型及 API 契约生成文件是否最新；不生成 dist、不运行测试、不操作漫画数据 |
| `npm run fix` | 先自动修复 lint，再格式化 src 下的 TypeScript 文件；lint 仍有错误或警告时返回失败并停止后续格式化 |
| `npm run test` | 先构建生成 dist，再运行测试；使用临时目录中的测试文件，可启动本机临时 HTTP 服务，不扫描真实漫画库或连接业务数据库；CI 门禁 |
| `npm run setup` | 初始化数据库、扫描并增量导入漫画、可选清理项目 Redis 缓存；保留已有 ID |
| `npm run setup:waifu2x` | 重新下载与更新 Windows 超分引擎，日常启动不需要执行 |
| `npm run db:init` | 初始化数据库并补齐既有表约束；需要 MySQL |
| `npm run comics:sync` | 扫描漫画目录、增量导入本次结果、可选清缓存；用于已有数据库的日常更新 |
| `npm run comics:preview-missing` | 只读扫描与查询，列出待新增软删除候选；不导入、不写文件、不清缓存 |
| `npm run comics:organize` | 先展开 original，再将无子目录漫画的根图片归入第1話；不更新数据库 |
| `npm run comics:fix-chapter-order` | 不重扫磁盘，修复数据库章节排序和封面，再可选清缓存 |
| `npm run cache:clear` | 清理本项目 Redis 缓存；Redis 不可用时失败；加 `-- --optional` 可在不可用时跳过 |
| `npm run types:web` | 校验路由与响应类型，生成并格式化 `web/types.ts`，更新 `docs/API接口清单.md` |
| `npm run types:web:check` | 只校验契约和上述两个文件，文件缺失或过期时失败；已包含在 lint 中 |

代码检查使用 `npm run lint`，类型检查通过 tsc --noEmit 完成，任一步失败即停止。
测试独立使用 `npm run test`；不需要 MySQL、Redis 或真实漫画目录，日志中的漫画
整理操作针对临时测试文件。fix 会修改源码，不能自动修复的问题需按输出手动修正；
修复后仍须分别运行 lint 和 test。
`.gitattributes` 将 TypeScript 文件的检出换行固定为 LF，与 Prettier 保持一致。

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
| `flutter pub run msix:create` | 构建 MSIX，需先构建 Windows 应用；MSIX 版本由发版脚本同步为系统版本加第四段零 |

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

## Web 管理端

从 `web/` 执行，管理页面使用 React Router，保留历史 URL。

| 命令 | 用途 |
| --- | --- |
| `pnpm install --frozen-lockfile` | 按锁文件安装依赖 |
| `pnpm dev` | 127.0.0.1:5173 开发服务，端口占用则失败 |
| `pnpm run lint` | Oxfmt 格式、Oxlint 与 TypeScript 类型检查 |
| `pnpm run fix` | Oxlint 自动修复后执行 Oxfmt 格式化 |
| `pnpm run build` | 类型检查并构建到 web/dist |
| `pnpm preview` | 127.0.0.1:4173 预览已有构建 |

两种服务均不自动换端口或结束占用者；preview 不作为生产部署且没有业务代理。
开发代理默认指向8888，可通过本机 `ADMIN_PROXY_TARGET` 调整。后端独立运行，管理端按需[单独部署](../web/README.md)。验证步骤见[管理端验证边界](../web/README.md#验证边界)。

后台 `/maintenance` 提供受保护的缺失/整理预览、同步和章节排序修复；默认关闭，配置 MAINTENANCE_TOKEN 后使用。写操作须确认，同步绑定成功缺失预览；实际整理仍只预览。接口、缓存协调与验证见[后台维护使用说明](后台维护使用说明.md)。原CLI仍可用。

## 书库维护

以下命令均从 `backend/` 执行。维护命令按 `db:*`、`comics:*`、`cache:*` 分组，各入口直接执行对应脚本，不保留旧名称别名。
`setup` 组合 `db:init` 与 `comics:sync`；同步内部依次扫描、导入和可选清缓存，必需阶段失败即停止。

### 初始化数据库

`backend/` 的 `npm run db:init` 按 DB_NAME 建立并选择目标库，缺省 comic；schema.sql 仅含表结构。
执行前核对目标；它不会把旧comic库搬迁到新库，也不代表任意历史结构均已兼容。见[数据库演进与兼容](数据库演进与兼容.md)。
初始化失败时查看固定中文提示和 db.initialize 的白名单错误码，CLI不再打印原始数据库异常；各维护命令的日志位置见[本地日志与排错](本地日志与排错.md)。

### 缺失预览与同步

在 backend 目录运行 `npm run comics:preview-missing` 可先审查当前缺失候选。命令不接受参数，
输出 `comic_missing_preview` JSON：`sourceRoot` 为配置入口绝对路径，`scannedComics` 为扫描数量，
`candidates` 列出尚未软删除的缺失漫画 ID、标题和作者；`alreadyDeletedMissing` 为已软删除且仍缺失数量，
`unknownRootSkipped` 为归属不明而跳过的数量。其他库和已扫描到的记录不计入缺失。
预览与同步、初始化、排序修复使用同一把维护锁；竞争失败不扫描。空扫描或扫描失败拒绝输出候选。
它不修改数据库、收藏或进度，不写扫描文件/历史，不操作 Redis，也不整理磁盘。
预览不是后续执行的确认令牌：sync 会重新扫描，非空但不完整挂载仍可能列出大量候选；异常时先检查挂载和目录。
预览的 missingGuard 显示 missingCount（新增软删除候选数）、visibleBeforeImport（当前库可见基数）、maxCount=10、maxPercent=20 和 blocked；blocked=true 仍可正常输出预览。
sync 在内容写入前及缺失事务前检查：超过 10 本或超过导入前可见漫画的 20% 就失败退出 1，恰好达到允许继续。最终检查沿用写入前基数，新增漫画不能稀释比例；已删除、其他库和未知归属不计基数。
写前失败不写业务数据，但扫描可能已保存快照；最终检查失败保留已提交内容批次，本次软删除与恢复事务均不执行。两种失败都不进入缓存阶段。
没有强制绕过参数；即使是计划内的大量移除也会拦截，应先检查挂载和目录。阈值不能证明扫描完整，预览也不是执行授权。若后续内容导入失败，候选不会被实际标记。
已有空作者同名重复记录仍沿用当前首次匹配规则，预览不保证修复这种历史歧义。

预览 JSON 的 `confirmation` 是候选校验码。审查候选后，可在 backend 目录执行：

```powershell
npm run comics:sync -- --confirm-missing <预览中的confirmation值>
```

请把占位内容替换为完整的 64 位小写十六进制校验码。参数只允许这一组选项；不支持重复、缺值、额外选项或 `--confirm-missing=值`。
写前及缺失事务前都会核对候选 ID/标题/作者、原可见数、根目录和配置数据库目标；不一致时退出 1 并提示重新预览。
写前失败不写业务数据；最终失败保留已提交内容批次，不执行软删除与恢复事务。数量保护优先，码正确也不能绕过 10 本/20%。
不带参数的同步保持原保护，`setup` 不会自动使用此参数。校验码可重复使用、没有过期时间，不是授权令牌；不冻结新增内容、恢复列表或图片，也不证明扫描完整或实际服务器身份。

### 同步结果与历史

`comics:sync` 结束时会尝试输出一条 `event: "comic_sync_result"` 的 JSON 摘要。
成功写 stdout，失败写 stderr 并退出 1；摘要前换行，避免接在进度条末尾。

| 字段 | 含义 |
| --- | --- |
| `runId`、`durationMs` | 本次运行编号、执行耗时；不包括模块加载 |
| `schemaVersion`、`completedAt` | 记录格式版本 1、UTC 完成时间；耗时与完成时间不包括历史写入 |
| `status` | `success` 或 `failed`；缓存按可选策略跳过仍可成功 |
| `stage` | `validate` 参数、`connect` 连接、`lock` 获锁、`scan` 扫描、`missing-check` 写前缺失检查、`import` 内容导入、`mark-missing` 缺失标记、`save` 导入后快照、`cache` 缓存、`close` 连接收尾 |
| `scannedComics` | 本次扫描的漫画数量，未知为 `null`；不是新增条数 |
| `database` | `not-started` 未开始导入；`partial-or-unknown` 可能已有批次或提交结果不确定；`completed` 内容和缺失标记均已确认完成 |
| `cache` | `not-started` 未进入缓存阶段；`unknown` 已进入但未取得最终结果；`cleared` 确认成功；`skipped` 未确认成功、按可选策略跳过，不证明 Redis 完全未改变 |
| `missingGuard` | 数量保护失败时的可选字段，包含候选数、固定基数、10 本/20% 阈值及 blocked；旧历史可无此字段 |
| `message` | 失败时的固定中文处理提示，不含原异常或连接凭据 |

例如 `status=failed, stage=save, database=completed` 表示数据库已完成，但本地扫描快照保存失败；
不能将其解释为数据库已回滚。`scan()` 自身首次保存快照失败则归 `scan` 阶段。
同一份摘要还会保存到 `backend/data/sync-history/`，成功和捕获失败都记录，锁竞争失败也可记录。
文件名包含完成时间和运行编号，可在 backend 目录下用 `Get-ChildItem data/sync-history -File` 查看。
目录已被 Git 忽略，无 HTTP 历史查询接口。配置等模块加载失败、进程崩溃或强制中止不保证留下记录。

正常保存并清理后，按 `completedAt`、`runId` 保留最新 20 条可识别记录，每条最多 4 KiB。
写入使用独占临时文件，完整关闭后以硬链接发布，拒绝覆盖同名记录；文件系统不支持硬链接时只发警告。
写入或清理失败不改变同步成功/失败及退出码；终端输出与落盘分别尝试，不相互阻断。
清理不递归，只处理命名与结构匹配的普通记录，`scan.json`、未知/损坏/过大文件、链接、子目录和历史残留临时文件不删除。
data 或历史目录本身是链接时拒绝保存。并发或清理失败可暂时超额，20 条不是整个目录的绝对磁盘上限，也不是断电保存保证。
现有扫描树、路径与进度日志仍保留，摘要安全化不等于全部终端输出脱敏。
同步使用本次扫描结果，`data/scan.json` 仅保留供检查，不作为下一次同步的输入。

### 目录整理

目录整理命令直接移动磁盘文件；执行前确认 `backend/.env` 中的漫画目录及数据备份，
整理后运行 `npm run comics:sync` 同步数据库。导入不删除旧章节或旧图片索引，
已导入的漫画改路径后仍可能需要人工核对旧索引。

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

目录整理遇到同名目标不覆盖，保留冲突项和未清空的 original，报告非零退出状态；
单个漫画出错后继续处理其余漫画，已完成的移动不回滚。含直接符号链接的漫画跳过并报错，
不跟随库内的链接目录；已有子目录或第1話同名目标时不归章。

## 本地维护互斥

数据库维护、独立扫描和目录整理默认共用 `backend/data/maintenance.lock`。所有协作入口须使用同一锁目录，可通过 `COMIC_MAINTENANCE_LOCK_DIR` 指定。锁被占用时命令会退出。若强制退出后锁文件残留，先停止全部维护任务和后端，核对锁内 PID 并确认进程已退出，再手动移除对应文件。请勿仅凭文件时间判断锁已失效。

### MySQL 服务级锁

数据库维护取得本地锁后，还会申请 MySQL 服务级锁。独立扫描和目录整理只使用本地锁。不同工作副本若使用不同锁目录，就无法靠本地锁保护同一书库。详见[本地协作维护互斥](../specs/import-pipeline.spec.md#本地协作维护互斥)。

`comics:sync` 现在先取得导入锁再扫描；同一 MySQL 服务已有协作导入、初始化或排序修复时，新的同步立即报错退出 1，
不扫描、不写库、不清缓存，也不结束原任务。同一服务的不同数据库也保守串行化；等待原任务结束后重新运行即可。
获取锁失败不会无锁继续。锁随写连接关闭释放，关闭超时会断开本地连接；网络故障时服务端可能稍后才感知断连。
`db:init` 同样先获锁再读取建表文件、执行 DDL，竞争时失败；已成功执行的 DDL 不会整体回滚，可按原幂等流程重试。
`setup` 的初始化和同步阶段分别持锁，中间会释放并重新获取，不是整体事务。
`comics:fix-chapter-order` 也在读取业务表前取得同一把锁；竞争失败不查询、更新或清缓存，等待原任务结束后再运行。
修复使用同一条持锁连接执行所有 Knex 查询，失败前已成功更新保留，不承诺整体回滚。

## 后端服务与排错

### 启动与端口

启动不隐式执行 stop，不自动结束占用进程或切换端口。只有实际监听成功后才打印
启动成功；端口占用会报告端口和 EADDRINUSE，请确认占用者后手动停止旧服务，
或修改 PORT 后重试。其他监听错误也报告错误码和系统调用信息，并以失败状态退出。

使用统一配置模块的入口要求 `PORT`、`DB_PORT`、`REDIS_PORT` 为完整十进制数字，
范围 1—65535，允许前导零；`1e3`、`8888abc`、空白、显式空串等均在加载配置时失败，
错误不回显配置原值。模块缺省值仍为 8888、3306、6379，但服务启动仍要求显式设置
PORT、DB_PORT。手动 `stop` 也会被任一非法端口配置阻止，因此其他平台成功跳过清理
的前提是配置有效。`db:init` 和直接调用 seed 在连接前按同一规则校验 DB_PORT，
缺省仍为 3306；这两个入口不额外要求 HTTP/Redis 端口。`comics:sync` 本身加载全局
配置，仍会校验三个端口。
启动失败先断开 Redis 并销毁数据库连接池，清理最多等待 5 秒后以状态码 1 退出。
`npm run dev` 的服务子进程失败后，nodemon 可能仍停留在等待代码变更状态；
监视器存活不代表后端已启动。`npm run start` 的启动失败也会返回失败；但控制台中断
可能同时作用于 npm 和服务子进程，两者的退出状态不一定相同，详见下表。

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
| 直接运行 Node | 在隔离 Windows 控制台中，系统 CTRL_C_EVENT / CTRL_BREAK_EVENT 分别触发 SIGINT/SIGBREAK；服务执行一次收尾并退出 0。实际生产监督器须给出至少 15 秒收尾预算并留调度余量，具体监督器尚未验收 |
| Windows `npm run start` | 临时项目采用相同的 npm → Node 启动方式，控制台事件广播后服务完成一次收尾。实测 npm 外层退出码为 Ctrl+C 下 1、Ctrl+Break 下 3221225786；服务日志均记录收尾状态 0。不能把包装层退出码等同于服务清理结果，也不能把控制台广播证明为 npm 主动转发 |
| Windows Ctrl+C / Ctrl+Break | 已通过系统 GenerateConsoleCtrlEvent 验证操作系统事件交付，不是 process.emit。工具 PTY 键盘字符输入仍未证明能生成事件；特殊终端、原始输入模式和忽略 Ctrl+C 的环境需另验 |
| Windows `npm run dev` 的默认重启 | nodemon 3.1.14 默认 SIGUSR2 路径调用 `taskkill /T /F` 结束其子进程树。临时文件变更实测旧服务退出、新服务启动，旧实例无 Shutdown 或数据库清理记录；未修改监视器，也未运行真实业务 dev 服务 |
| 非 Windows nodemon 重启 | 服务接收 SIGUSR2，成功收尾后重新以该信号退出；nodemon 还会向子进程树发信号，活动推理不保证完成。本机未做非 Windows 实测 |
| 手动 `npm run stop` 或外部强杀 | 仍为强制终止，不能保证异步清理；不是本节的正常停机入口 |

一次性隔离检查通过：退出处理路径、慢请求完成、晚到请求拒绝、重复信号、初始化中
退出、10 秒工作截止、5 秒清理截止，以及受控推理子进程取消与缓存保留。使用替身触发
信号处理路径不等于操作系统实际信号交付；没有连接真实 MySQL/Redis 或启动 GPU 引擎。

2026-12-09 补充平台验证：Windows、Node **24.11.1**、npm **11.15.0**、nodemon
**3.1.14**。一次性脚本在专属隐藏控制台执行当前编译产物的启动入口，依赖通过白名单
替身隔离，HTTP 使用临时端口。系统事件只广播到该验证控制台；nodemon 只监视临时
文件，重启只涉及它创建的临时进程树。等待并核对服务进程退出后才记录结果。

首次 Ctrl+C 验证未交付事件，排查发现需在验证控制台显式清除继承的“忽略 Ctrl+C”
属性；重新验证后 Node 与 npm 子进程均收到 SIGINT。这是验证环境条件，不是服务端
业务代码缺陷。实现依据见 [Microsoft 控制台事件文档](https://learn.microsoft.com/en-us/windows/console/generateconsolectrlevent)
与[处理器及继承属性说明](https://learn.microsoft.com/en-us/windows/console/setconsolectrlhandler)。
这些结果不覆盖真实数据库断开、GPU 引擎、非 Windows 系统或具体生产监督器；也不证明
强杀时可以清理。生产环境若需要可靠的正常停机，应核对直接被监督的 Node 进程收到
什么信号，并分别观察服务日志与监督器状态。

终端信号与 Windows `process.kill()` 的区别见 [Node 信号文档](https://nodejs.org/download/release/v24.11.0/docs/api/process.html#signal-events)；
关闭监听与强制关闭连接的语义见 [Node HTTP 文档](https://nodejs.org/download/release/latest-v24.x/docs/api/http.html#serverclosecallback)。

### 存活与数据库就绪

| 接口 | 用途与结果 |
| --- | --- |
| `GET /api/health` | 保留 Flutter 服务器身份检查；200 与 `data.status="ok"`，不访问数据库或 Redis |
| `GET /api/ready` | 执行轻量 `SELECT 1`；成功为200与 `data.status="ready"`，失败或超过1.5秒为503、固定中文消息与 `data=null` |

两个接口都使用标准 code/message/data 结构并禁止缓存；调试页常用接口目录可找到它们。
手动查询运行中的服务时可使用 `curl.exe -i http://localhost:<端口>/api/health` 或
`curl.exe -i http://localhost:<端口>/api/ready`，把 `<端口>` 替换为实际配置。
ready 会访问配置的数据库，仅在明确需要探测该服务时调用；本次开发验证使用隔离替身。

并发就绪请求共享一次探测，1.5秒只限制响应等待，不代表SQL已取消；底层查询未结束时
后续请求继续返回未就绪，不启动更多SQL。查询真正结束后可再次探测，恢复不需要重启进程。
Redis故障可降级，不单独使ready失败；ready也不检查表结构、业务写权限、漫画文件或GPU。
不要将ready的503直接解释为进程死亡或配置无条件重启策略。

### 进程级异常退出

`uncaughtException`（未捕获异常）与 `unhandledRejection`（无人处理的 Promise 拒绝）
触发致命退出：同步尽力停止监听、断开 HTTP、终止本实例推理子进程、断开 Redis，
随后退出 1。不等待正常停机的 10+5 秒预算，也不等待异步数据库销毁。即使正在正常
停机或处理启动失败，致命异常仍会立即转为失败退出。

日志形如 `[Fatal] uncaughtException，pid=1234，停止服务并退出 1。`，只保留事件类别
和进程号，不输出异常正文、原始堆栈或任意对象，避免凭据泄露和异常 getter 再次抛错。
该取舍意味着不能仅凭致命日志定位代码行；应结合可控业务日志和隔离复现排错。
日志写失败或单项同步释放抛错也不能阻止失败退出。

正常捕获并返回的业务错误、ready的503、Redis缓存降级不触发该策略。处理器注册前的
依赖加载错误、V8/原生崩溃、内存耗尽、外部强杀不在此保证范围内；异常时不能承诺在途
写入回滚、子进程close事件或临时文件清理完成。服务内部不自动重启，生产监督器及
重启退避须单独配置和验收；nodemon等待代码变更不代表异常服务仍在运行。

本步用真实独立子进程的throw/reject验证11个隔离场景，包括启动、停机、strict模式、
日志失败、释放抛错和已捕获错误的正常对照；没有连接真实数据库或启动GPU引擎。
区分正常排空与致命同步退出的依据见 [Node 未捕获异常说明](https://nodejs.org/download/release/v24.11.0/docs/api/process.html#warning-using-uncaughtexception-correctly)。

## 参数校验与错误输入

完整入口清单见[后端参数校验](后端参数校验.md)。HTTP、环境数值和维护参数已集中梳理。

- 环境整数仅在未设置时使用默认值；显式空串、空白、科学计数法或尾缀不再静默回退。
  WAIFU2X_ENABLED 仅 0/1；TIMEOUT_MS 上限 2147483647，CACHE_MB 上限 8589934591，
  IMAGE_MAX_CONCURRENT_READS 为正安全整数。错误只说明字段及规则，不回显配置原值。
- stop、db:init、独立 scan、comics:fix-chapter-order、setup:waifu2x
  不接受额外参数；不能给它们传 --dry-run 来模拟预览，现会在实际操作前失败。
- comics:sync 只接受可选的 --confirm-missing 与一个 64 位小写十六进制校验码，不接受 --dry-run。
  organize 继续支持 --dry-run，但 --root/--comic 各自不可重复，也不可混用。
- 默认执行行为不变：未指定预览的维护操作仍是真实操作。本轮只用隔离替身验证，
  不表示已对真实漫画库执行过整理、初始化、导入、清理或修复。

## 请求耗时与错误日志

访问日志不记录查询串。访问日志与已接入的错误日志同时写入本地文件，位置、轮转及查看命令见[本地日志与排错](本地日志与排错.md)。服务默认使用 backend/logs，维护命令使用对应子目录；不拦截所有终端输出。

排查单次请求时，可从响应头 `X-Request-Id` 取得服务端关联 ID，在访问日志或
`/requests` 搜索相同 ID；浏览器跨源请求也可读取该头。缓存命中仍有独立 ID。
请求页只保留最近500条且排除部分轮询/健康检查，因此找不到记录不代表请求未到达。

通过 `npm run dev` 或构建后 `npm run start` 启动时，服务入口自动初始化 OpenTelemetry
mysql2 观测，无需另启 Collector。安装新依赖后重启自己的后端实例，访问 `/requests`
查看原耗时格中的“数据库调用”：次数、累计耗时、失败与未完成数。字段缺失或初始化
不可用显示“未采集”；仅缓存命中等没有观测到调用的请求可显示零。
该耗时是驱动跨度，含事务控制，可能与“取连接”重叠，不可相加减计算剩余耗时。
HTTP 超时后底层调用可能继续，明细保留结束时快照；失败数不等同于接口失败数。
只保留本地数字统计，不输出原始 SQL、跨度或错误消息，未配置外部遥测导出。
取连接耗时的解读和执行计划示例见[慢查询定位](本地日志与排错.md#慢查询定位)。

请求页的“接口耗时汇总”可按路由模板查看次数、平均、P95及最大耗时，例如不同漫画ID
合并为 `GET /api/comics/:id`。默认普通接口，可切换“全部请求”查看现有采集范围；
汇总随类别变化，下方明细搜索/状态/缓存筛选不影响它。数据仅来自全局最近500条已结束
请求，失败与中断也参与统计；P95取排序后第ceil(0.95×样本数)项，小样本慎作结论。
健康检查、后台快照和部分GET轮询仍排除，未结束请求尚无样本；这不是所有接口的长期历史。
HTTP总耗时使用现有请求观测，OpenTelemetry继续负责数据库调用，两者不能混称SQL耗时。
预检带响应头并进入终端及文件访问日志，但不进入面板业务明细；停机入口直接返回的503没有此保证。

已捕获业务失败会输出一行 `backend_failure` JSON，可按 `requestId` 与访问日志关联。
`operation` 表示失败操作，`code` 只保留已知网络/数据库/文件错误码，未识别为 UNKNOWN；
不会打印原 SQL、异常堆栈或配置。共享后台任务的 requestId 为 null，超分任务可按 taskKey
定位。CLI、第三方库和未被 Controller 捕获的异常尚未全部纳入该保证，不能据此认为全部
日志都已脱敏。日志输出失败不会覆盖业务响应。

进入 Express 错误链的剩余请求失败现有统一兜底：未发头时返回固定错误JSON，
有效框架状态保持、未知错误500；5xx或已发头失败可按 `operation=http.unhandled`
及请求ID查找安全日志。已开始传输的失败会断开连接，不追加第二段JSON。
这不处理脱离请求链的后台异常；进程级致命异常仍按原策略退出，普通未匹配404保持原行为。

独立扫描、章节排序修复及手动 stop 的捕获错误同样只记录固定提示和安全错误码，操作名分别为 maintenance.scan、maintenance.fix-chapter-order、maintenance.stop。正常目录树/进度及系统命令输出仍保留；正常操作输出仍可能包含文件路径。stop 仍是手动强制结束占用进程的命令，不因日志改动变成安全的进程身份检查。

## 阅读进度版本接口与升级

后端提供 `GET /api/comics/:id/progress`，成功 data 为 `{ comicId, revision }`，无进度为版本 0；响应不缓存。
现有 PUT 正文可增加 `expectedRevision`（JSON 整数 0—4294967295）：版本一致才保存并返回新 revision，过期409。
例如先读到版本 2，提交 `{ "chapterId": 10, "pageNumber": 3, "expectedRevision": 2 }`，成功后版本为 3。
同页成功提交也递增版本；重复旧版本可能409，不保证重试返回成功。不能在冲突后无条件刷新版本重放旧位置。
旧客户端不带字段仍兼容，仍可能乱序覆盖；新 Flutter 上传会先读版本并携 expectedRevision，严格核对成功确认。冲突或超时保留本机断点，等待下次补传。

使用新后端前需备份、停止旧后端并对实际业务库补充 reading_progress.revision。
现有 `npm run db:init` 按 DB_NAME（缺省comic）幂等补列且不清空数据；执行前核对实际目标，它不会搬迁旧comic库的数据，也不能自动修正任意旧表结构。
只升级结构时不要运行 setup（它还会同步漫画库）。本轮没有执行真实库迁移。
之后再启动新后端，再发布带版本条件的客户端（建议 patch）。新客户端连接旧后端时本机续读可用，但无法成功同步，不会降级无条件写入；旧后端混跑或回退不维护 revision，不能保持条件写入保护。回退保留列，不自动删列或恢复数据。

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
按照[仓库工作约定](../AGENTS.md)，每项任务从最新的 `origin/master` 创建独立的 `codex/<任务名>` 分支。每步验证后提交，推送任务分支并创建以 `master` 为目标的 PR，由用户审核合并。禁止直接向 `master` 提交或推送。部署和发布需另行授权。

例如准备下一版本（版本号按实际情况替换）：

```text
/release 1.2.3 优化阅读体验，修复搜索问题
```

合并该命令创建的 PR 后，再运行：

```text
/release publish 1.2.3
```

单独输入 `/release` 会先询问版本号。新增命令若未显示，重新打开本项目的
Claude Code 会话后再输入 `/` 查看命令列表。

## 改完代码后检查版本

在仓库根目录执行。默认检查本地改动，提交后可指定比较范围。检查不会修改版本号。

```powershell
./scripts/check-version.ps1
# 检查最近一次提交
./scripts/check-version.ps1 -BaseRef HEAD~1 -Committed
# 已评估为兼容新功能时，核算自上个正式标签以来的候选次版本
./scripts/check-version.ps1 -BaseRef v1.2.2 -Committed -Impact minor
```

将示例标签替换为实际上一正式版本。兼容修复使用 `patch`，兼容新功能使用 `minor`，破坏性变更使用 `major`，无需发布使用 `none`。不指定时列出候选方案，具体判断见[版本规范](../specs/versioning.convention.md#变更后的版本检查)。

## PowerShell 手动发版

从仓库根目录执行。脚本入口仍为 `scripts/release.ps1`；它会写发布文件、自动提交
并创建本地标签，运行前确保暂存区和已跟踪文件没有其他未提交修改。

```powershell
git fetch origin master
git switch -c codex/release-1.2.3 origin/master
Push-Location app
dart format --output=none --set-exit-if-changed lib/ test/
flutter analyze
flutter test
Pop-Location
Push-Location backend
npm run lint
npm run test
Pop-Location
Push-Location web
pnpm run lint
node --test tests/version.test.mjs
pnpm run build
Pop-Location
# 版本号按实际情况替换，先按版本与更新规范汇总变更
.\scripts\release.ps1 -Version 1.2.3 -ChangeType patch -CompatibilityNotes "兼容旧客户端，无需提高最低版本" -Notes "本次更新内容"
git push -u origin codex/release-1.2.3
gh pr create --base master --title "发布 v1.2.3" --body "更新版本号及发布说明"
```

检查根版本和三端发布文件、提交和本地标签正确，并自行合并 PR 后，再执行：

```powershell
git push origin v1.2.3
```

GitHub Actions 的 `Release` 工作流将 `comic-setup.exe`、`app-release.apk`、`comic-web.zip`、`comic-backend.zip` 和 `update.json`
上传到草稿 Release，重新下载核验后才发布并设为 latest。推送标签只是触发构建，
五个资产就绪且正式发布才算完成。失败草稿可重试，正式 Release 禁止覆盖。

现有标签构建失败时，将流程修复合并到 `master` 后手动重试，无需删除或重推标签：

```powershell
gh workflow run release.yml --ref master -f tag=v1.2.2
```

也可在 GitHub Actions 的 `Release` → `Run workflow` 中选择 `master`，填写 `tag`。
发布工具使用主分支版本，应用及发布文件固定使用原标签提交；上一版本从已正式发布的
稳定 Release 中按版本数值选择，不依赖标签祖先关系。已公布的目标或有更高正式版本时拒绝重试。

版本由根目录 `version.json` 统一管理。提高最低支持版本时指定统一门槛及原因。以下只演示不兼容版本的发版参数。

```powershell
.\scripts\release.ps1 -Version 2.0.0 -ChangeType major -CompatibilityNotes "旧协议不兼容" -Notes "升级接口" -MinimumSupportedVersion 2.0.0 -MinimumSupportReason "停止支持旧协议"
```


部署时先验证五个资产可用。先部署仍兼容旧客户端的后端和管理端，再安排客户端升级。无版本头的旧程序在首次启用非零门槛后会被拦截。

- 解压 `comic-backend.zip`，准备 Node.js 24.11.1、pnpm 10.24.0、环境变量、数据库及书库挂载。在解压目录执行 `pnpm install --prod --frozen-lockfile` 后运行 `npm start`。此包只带编译产物和运行所需文件，配置及超分工具需单独准备。数据库初始化使用 `node dist/db/init.js`，初始化前请备份。
- 解压 `comic-web.zip` 到站点根目录，配置前端路由回退及 `/api`、`/static` 转发。入口与资源就绪后再公开 `version.json`。
- 后端默认使用内置版本。如需外部启动检查，将已核验的统一 `update.json` 保存到部署目录，并将 `COMIC_BACKEND_VERSION_FILE` 指向该文件。
