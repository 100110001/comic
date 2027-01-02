# 项目命令速查

[返回文档导航](README.md) · [首次运行](../Readme.md#快速开始) · [提交前检查](../Readme.md#检查与部署)

| 任务 | 直接跳转 |
| --- | --- |
| 开发与构建 | [后端](#后端终端命令) · [客户端原型](../design/README.md#本地预览) · [Flutter 阅读器](#flutter-终端命令) · [Web 管理端](#web-管理端) |
| 维护书库 | [可视化导入](后台维护使用说明.md#从下载目录导入漫画) · [初始化](#初始化数据库) · [导入与备份](#离线导入与备份) · [缺失预览与同步](#缺失预览与同步) · [同步结果](#同步结果与历史) · [目录整理](#目录整理) · [维护锁](#本地维护互斥) |
| 排查服务 | [启动与端口](#启动与端口) · [健康检查](#存活与数据库就绪) · [停机](#正常停机与平台边界) · [异常退出](#进程级异常退出) · [请求与日志](本地日志与排错.md#请求耗时与错误日志) · [参数校验](#参数校验与错误输入) |
| 协作与升级 | [项目技能](#项目技能与聊天命令) · [版本检查](#改完代码后检查版本) · [合并前检查](#合并前检查) · [手动发版](#powershell-手动发版) · [数据库维护与恢复](数据库维护与恢复.md) |

## 后端终端命令

以下命令均从 `backend/` 执行。CI 使用 Node.js **24.24.0** 和 pnpm **10.24.0**，
通过 `pnpm install --frozen-lockfile` 恢复依赖，分别运行 `pnpm run lint` 与 `pnpm run test` 完成后端门禁。

下表按 `package.json` 的 `scripts` 顺序列出。`<…>` 需要换成实际值，带空格的路径请加引号。

| 命令 | 用途及实际影响 |
| --- | --- |
| `npm run dev` | 启动开发服务并保留重启日志。Windows 只监听 `src`，其他平台监听入口和已加载的模块。端口被占用时子进程非零退出，不自动清理端口 |
| `npm run stop` | 手动强制终止 Windows 配置端口上的监听进程，不核实进程身份；其他平台提示跳过 |
| `npm run build` | 编译 TypeScript 到 `dist/` |
| `npm run start` | 运行已编译的 `dist/server.js`，需先构建 |
| `npm run lint` | 依次执行 Oxfmt 格式检查、Oxlint、TypeScript 类型及 API 契约生成文件是否最新；不生成 dist、不运行测试、不操作漫画数据 |
| `npm run fix` | 先用 Oxlint 自动修复，再用 Oxfmt 格式化 src；lint 仍有错误或警告时返回失败并停止后续格式化 |
| `npm run test` | 先构建生成 dist，再运行测试；使用临时目录中的测试文件，可启动本机临时 HTTP 服务，不扫描真实漫画库或连接业务数据库；CI 门禁 |
| `npm run bench:storage` | 构建后用合成样本测量存储和查询性能 |
| `npm run setup` | 先初始化 SQLite，再直接扫描并增量同步，适合从文件新建书库 |
| `npm run db:init` | 创建空库或按 Drizzle 迁移升级指定的 SQLite 文件，校验完整性和外键 |
| `npm run db:generate` | 开发者在调整 Drizzle 表定义后生成待审查的迁移文件 |
| `npm run db:import -- ../comic.sql data/comic.db` | 从离线导出生成新库。追加 `--verify` 时只核对已有库 |
| `npm run db:backup -- <新文件>` | 将当前 SQLite 库备份为独立文件 |
| `npm run db:restore -- <备份> <新文件>` | 从备份恢复到新文件，核验后再切换配置 |
| `npm run comics:sync` | 重新扫描漫画目录、分批更新索引，最后统一标记缺失或恢复 |
| `npm run comics:rename -- 42` | 仅列出候选目录、歧义和需要核对的问题 |
| `npm run comics:rename -- 42 "[作者] 新名"` | 预览 ID 为 42 的单本改名，只有附上有效确认码才写库 |
| `npm run comics:health` | 只读比对磁盘和索引，输出异常数量、相对路径样例与核对建议 |
| `npm run comics:preview-missing` | 只读扫描与查询，列出待新增软删除候选；不导入、不保存扫描快照、不清缓存 |
| `npm run comics:organize` | 将章节迁入 original，漫画根散图归入 original/默认；不更新数据库 |
| `npm run comics:fix-chapter-order` | 不重扫磁盘，修复数据库章节排序和封面，再可选清缓存 |
| `npm run cache:clear` | 更新 SQLite 中的缓存代际，使各进程的旧 Keyv 缓存失效。加 `-- --optional` 可在更新失败时跳过 |
| `npm run types:web` | 校验路由与响应类型，生成并格式化 `web/types.ts`，更新 `docs/API接口清单.md` |
| `npm run types:web:check` | 只校验契约和上述两个文件，文件缺失或过期时失败；已包含在 lint 中 |

代码检查使用 `npm run lint`，类型检查通过 tsc --noEmit 完成，任一步失败即停止。
`npm run test` 独立运行测试，使用临时 SQLite 数据库和合成样本，日志中的漫画
整理操作针对临时测试文件。fix 会修改源码，不能自动修复的问题需按输出手动修正；
修复后仍须分别运行 lint 和 test。
后端与管理端使用相同版本的 Oxlint 和 Oxfmt。后端检查 `src/`，沿用 80 列格式，TypeScript 文件按 LF 检出。`npm run types:web` 使用 Oxfmt 的 Node.js 接口生成管理端类型，不要手工编辑 `web/types.ts`。

两个项目均直接安装 TypeScript 7，可在各自目录运行 `pnpm exec tsc --version` 核对。后端的 API 契约生成器使用 `typescript/sync` 和 `typescript/ast`。开发服务和命令行脚本由 Node.js 24.24.0 原生运行 `.ts` 文件。Node.js 只去除类型标注，提交前仍需运行 `npm run lint` 和 `npm run test`。生产服务继续执行 `npm run build` 生成的 `dist/server.js`。部署时保留配套的 `package.json`，确保 Node 按 ES 模块加载构建产物。

`pnpm why tsx` 仍会显示数据库迁移工具 `drizzle-kit` 的传递依赖，项目脚本不直接使用它。

后端使用 Node.js 内置的 `node:sqlite`，无需单独安装 SQLite 驱动。运行 `node -p "process.versions.sqlite"` 核对版本，至少需要 3.51.3。切换驱动前先按[数据库维护与恢复](数据库维护与恢复.md)备份。现有结构匹配的书库可直接使用，无需重新导入或初始化。

## Flutter 终端命令

以下命令均从 `app/` 执行。CI 固定 Flutter **3.50.4**，依赖以 `pubspec.lock` 为准。

| 命令 | 用途 |
| --- | --- |
| `flutter pub get` | 按锁定文件恢复依赖 |
| `dart format --output=none --set-exit-if-changed lib/ test/` | 只检查格式，格式不符时失败；CI 门禁 |
| `flutter analyze` | 静态分析与 `flutter_lints` 校验，CI 门禁 |
| `flutter test` | 执行测试，变更完成门禁 |
| `flutter run` | Windows 上只连接一台 Android 设备且未运行其他模拟器时，自动选中这台设备。要运行桌面或浏览器版本，使用下方指定平台的命令。 |
| `flutter run -d windows` | 运行 Windows 应用 |
| `flutter run -d chrome` | 启动 Flutter Web 阅读器，默认地址为 [http://localhost:8080](http://localhost:8080)，端口由 [web_dev_config.yaml](../app/web_dev_config.yaml) 配置 |
| `flutter devices` | 列出设备，随后可用 `flutter run -d <设备 ID>` |
| `flutter run -d <Android 设备 ID>` | 默认安装调试版 `Comic Dev`，可与正式版 `comic` 共存。调试版不会继承正式版保存的服务器地址。连接同一服务器时，两者仍共享服务端数据。 |
| `flutter doctor` | 检查开发环境 |
| `dart format lib/ test/` | 格式化应用与测试代码 |
| `flutter pub outdated` | 查看可升级依赖 |
| `flutter pub upgrade` | 升级约束范围内的依赖并更新锁定文件 |
| `flutter pub upgrade <包名>` | 升级指定依赖 |
| `flutter build windows --release` | 构建 Windows 应用 |
| `flutter build apk --release` | 构建 Android APK |
| `ISCC installer.iss` | 先运行 `flutter build windows --release`，再生成 `installer/comic-setup.exe`。输出目录由 Git 忽略，已有本机副本可能过期，正式版请从 [GitHub Releases](https://github.com/100110001/comic/releases) 下载 |
| `flutter build web` | 构建 Web 静态资源 |
| `flutter pub run msix:create` | 构建 MSIX，需先构建 Windows 应用；MSIX 版本由发版脚本同步为系统版本加第四段零 |

运行中的 Flutter 终端可按 `r` 热重载、`R` 热重启。

Android 仅默认的 debug 模式使用独立应用 ID。`--profile` 和 `--release` 仍使用正式版 ID，保留正式版数据时请勿用这两种模式调试。

真机上的 `127.0.0.1` 指向设备自身。要让 `Comic Dev` 默认连接开发电脑，在 `app/android/app/src/debug/assets/flutter_assets/comic-debug-server.txt` 中写一行设备能访问的地址，例如 `http://192.168.1.10:8888`。这个文件由 Git 忽略，只打进调试包，请勿写入凭据。电脑 IP 变化后修改文件，停止调试再执行 `flutter run`。设置页已保存的地址优先。

Windows 上可直接使用默认 Pub 缓存。Android 工程与插件源码不在同一盘时，Gradle 只对跨盘插件关闭 Kotlin 增量编译，无需设置 `PUB_CACHE` 或添加 `--no-pub`。

Windows 首次调试需要编译窗口和托盘原生库。建议在同一终端运行测试和调试，避免同时构建
Debug 和 Release。若启动反复变慢，用 `flutter run -d windows -v` 查看
`Rerunning build for cnativeapi` 后的原因。切换终端导致 `PATH` 变化时可能需要重新编译。

### Flutter 配置归属

下表路径相对 `app/`。最初以 Flutter 3.38.9 生成的同名四平台项目为对照。升级 SDK 时保留平台定制，并核对生成文件。

| 来源 | 文件 | 维护方式 |
| --- | --- | --- |
| Flutter 模板 | `android/.gitignore`、`ios/.gitignore`、`windows/.gitignore`、Android 顶层 Gradle 配置、iOS 工程配置、Windows CMake 配置 | 保留平台默认值，仓库根目录只补充额外忽略项 |
| Android 构建工具 | `android/settings.gradle.kts`、`android/gradle.properties`、`android/gradle/wrapper/gradle-wrapper.properties` | 固定 Android Gradle 插件 9.3.1 和 Gradle 9.5.0，使用插件内置的 Kotlin。仅跟踪版本配置，不提交本地缓存和包装器二进制文件。 |
| Flutter Web 模板 | `web/index.html`、`web/manifest.json` | 属于阅读器的浏览器入口。独立 React 管理端位于仓库根目录的 `web/` |
| 工具生成 | `.metadata`、`pubspec.lock`、`windows/flutter/generated_*` | 分别由 Flutter、Pub 和插件注册工具维护，不手工清理。空项目未安装依赖时可能没有锁文件和插件注册文件 |
| 模板上定制 | `pubspec.yaml`、`analysis_options.yaml`、`android/app/build.gradle.kts`、`android/app/src/main/AndroidManifest.xml` | 保留项目依赖、MSIX 版本、静态分析、[固定签名](android-signing.md)、联网和安装更新权限 |
| Comic 维护 | `installer.iss`、`lib/config.dart`、`lib/system_version.dart` | 安装器和版本常量由项目发布脚本同步，接口与更新地址由项目配置维护 |

### 从仓库根目录执行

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

后台 `/library` 可检索书库。用 `/import` 选择标准目录并对比章节，同页 `/import#tasks` 查看进度、续传和确认移动后的来源清理，`/import#backups` 可恢复替换前的章节。本机未设凭据时导入工作台仅限同源回环访问。`/maintenance` 提供缺失预览、整理预览、健康检查、同步和章节排序修复，需要 `MAINTENANCE_TOKEN`。同步绑定成功的缺失预览。正式目录整理仍通过命令行执行。详见[后台维护使用说明](后台维护使用说明.md)。

## 书库维护

以下命令均从 `backend/` 执行。维护命令按 `db:*`、`comics:*`、`cache:*` 分组，各入口直接执行对应脚本，不保留旧名称别名。
日常使用只需本机 SQLite 文件和漫画目录。Keyv 缓存保存在后端进程内，重启后按需重建。

### 初始化数据库

`COMIC_DB_PATH` 默认指向 `backend/data/comic.db`。自定义路径建议使用绝对路径，数据库和备份均放在漫画目录以外的本机磁盘。启动时校验数据库及迁移版本，文件缺失、空库或版本不匹配会报错。

- 从漫画目录新建书库时，先运行 `npm run db:init`，再预览和同步。希望初始化后直接同步时可运行 `npm run setup`。
- 已有离线导出时，直接按下节导入。不要先在同一目标上执行初始化或 `setup`，否则目标已存在，导入会停止。
- 升级 SQLite 结构前先停写，用与旧库版本匹配的工具制作备份，再运行 `npm run db:init`。更新版本不会自动重扫漫画目录。
- 仅核查书库时设置 `COMIC_DB_READ_ONLY=1` 并重启服务。命令行可运行健康检查、缺失预览、改名预览和整理预览。Web 在只读模式拒绝所有新任务，包括预览。初始化、导入写库、同步、排序修复、确认改名、修改缓存代际和实际整理均需可写模式。恢复写入时设为 `0` 并重启。

### 离线导入与备份

从仓库根目录的旧版 SQL 导出迁移时，先暂停旧应用写入，保留原始导出，无需运行旧数据库服务。下面两条命令显式指定输入和目标，先导入到尚不存在的文件，再对同一文件做只读核对。

```powershell
npm run db:import -- ../comic.sql data/comic.db
npm run db:import -- ../comic.sql data/comic.db --verify
```

核对命令输出的源文件摘要和各表行数。请在新库接收写入之前完成比对，之后的收藏、进度和索引变化都会导致差异。导入保留原有 ID、收藏和阅读记录，不复制漫画原件。另用只读模式抽查封面、章节和断点。若目标与配置路径不同，应在停机后明确设置 `COMIC_DB_PATH`。

备份和恢复均生成新文件，拒绝覆盖已有目标。以下示例使用两条尚不存在的路径。

```powershell
npm run db:backup -- data/backup-01.db
npm run db:restore -- data/backup-01.db data/recovered-01.db
```

恢复后先在隔离环境中指向 `data/recovered-01.db` 核对，确认后再切换。不要在运行时直接替换数据库文件或只复制主文件，尚未合入主文件的提交可能仍在 WAL 中。详见[数据库维护与恢复](数据库维护与恢复.md)。

### 缺失预览与同步

在 `backend/` 运行 `npm run comics:preview-missing` 审查缺失候选。命令不接受参数，
输出 `comic_missing_preview` JSON。`sourceRoot` 为配置入口绝对路径，`scannedComics` 为扫描数量，
`candidates` 列出尚未软删除的缺失漫画 ID、标题和作者；`alreadyDeletedMissing` 为已软删除且仍缺失数量，
`unknownRootSkipped` 为归属不明而跳过的数量。其他库和已扫描到的记录不计入缺失。
预览与同步、初始化、排序修复使用同一把维护锁；竞争失败不扫描。空扫描或扫描失败拒绝输出候选。
它不修改数据库、收藏或进度，不写扫描文件/历史，不清缓存，也不整理磁盘。
同步会重新扫描。若非空挂载只包含部分文件，预览也可能列出大量候选。异常时先检查挂载和目录。
预览的 missingGuard 显示 missingCount（新增软删除候选数）、visibleBeforeImport（当前库可见基数）、maxCount=10、maxPercent=20 和 blocked；blocked=true 仍可正常输出预览。
sync 在内容写入前及缺失事务前检查：超过 10 本或超过导入前可见漫画的 20% 就失败退出 1，恰好达到允许继续。最终检查沿用写入前基数，新增漫画不能稀释比例；已删除、其他库和未知归属不计基数。
写前失败不写业务数据，但扫描可能已保存快照；最终检查失败保留已提交内容批次，本次软删除与恢复事务均不执行。两种失败都不进入缓存阶段。
没有强制绕过参数；即使是计划内的大量移除也会拦截，应先检查挂载和目录。阈值不能证明扫描完整，预览也不是执行授权。若后续内容导入失败，候选不会被实际标记。
同名优先精确匹配标题。扫描目录、章节或已有记录存在匹配歧义时，预览和同步在首批写入前停止，请核对书库归属及重复目录。

预览 JSON 的 `confirmation` 是候选校验码。审查候选后，可在 backend 目录执行：

```powershell
npm run comics:sync -- --confirm-missing "本次预览的完整确认码"
```

请把占位内容替换为完整的 64 位小写十六进制校验码。参数只允许这一组选项；不支持重复、缺值、额外选项或 `--confirm-missing=值`。
写前及缺失事务前都会核对候选 ID/标题/作者、原可见数、根目录及旧根映射、书库标识、SQLite 库身份和数据库文件的绝对路径；不一致时退出 1 并提示重新预览。
写前失败不写业务数据；最终失败保留已提交内容批次，不执行软删除与恢复事务。数量保护优先，码正确也不能绕过 10 本/20%。
不带参数的同步仍受数量保护，`setup` 不会自动使用此参数。校验码只用于核对预览状态，可以重复使用，没有过期时间。即使备份副本保留了原库身份，切换到其他文件后也需要重新预览。它不会冻结新增内容、恢复列表或图片，也不证明扫描完整或文件内容一致。

### 同步结果与历史

`comics:sync` 结束时会尝试输出一条 `event: "comic_sync_result"` 的 JSON 摘要。
成功写 stdout，失败写 stderr 并退出 1；摘要前换行，避免接在进度条末尾。

| 字段 | 含义 |
| --- | --- |
| `runId`、`durationMs` | 本次运行编号、执行耗时；不包括模块加载 |
| `schemaVersion`、`completedAt` | 记录格式版本 1、UTC 完成时间；耗时与完成时间不包括历史写入 |
| `status` | `success` 或 `failed`；缓存按可选策略跳过仍可成功 |
| `stage` | `validate` 参数、`lock` 获锁、`connect` 连接、`scan` 扫描、`missing-check` 写前缺失检查、`import` 内容导入、`mark-missing` 缺失标记、`save` 导入后快照、`cache` 缓存、`close` 连接收尾 |
| `scannedComics` | 本次扫描的漫画数量，未知为 `null`；不是新增条数 |
| `database` | `not-started` 未开始导入；`partial-or-unknown` 可能已有批次或提交结果不确定；`completed` 内容和缺失标记均已确认完成 |
| `cache` | `not-started` 未进入缓存阶段；`unknown` 已进入但未取得最终结果；`cleared` 末次缓存代际更新成功；`skipped` 本次收尾未确认成功，已提交批次仍会更新代际 |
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

### 健康检查与单本改名

从 `backend/` 执行 `npm run comics:health`。先处理无法检查的挂载和权限问题，再核对缺失索引与未入库图片。跳号和同名只作线索。[管理页](后台维护使用说明.md)也能运行检查。

手动改了单本漫画的文件夹名，且还没有同步时，可保留原漫画、章节和图片 ID。先备份数据库，保留原件，暂停同步和其他文件整理。核对原书 ID、新目录和图片内容。以下示例中的 42 和目录名需要替换。

先列出候选，选择一个具体目录后再获取确认码。多个候选需要逐一核对。

```powershell
npm run comics:rename -- 42
npm run comics:rename -- 42 "[作者] 新名"
```

核对输出中的标题、作者、匹配图片数、收藏、断点和软删除状态。若 willRestore 为 true，执行后作品会恢复可见。状态改变后旧确认码失效。在每台设备的详情 → 书库管理 → 改名影响核对完成记录、分类和书签，最好在旧书仍可访问时做这一步。命令只比对路径和文件信息，无法凭同名文件证明内容一致。确认属于同一本书后才执行下一条，将占位符替换为本次输出的 confirmation。

```powershell
npm run comics:rename -- 42 "[作者] 新名" --confirm "本次确认码"
```

改名校验码绑定库身份和数据库文件路径。执行时先复核目录和文件，再在写事务中确认索引、收藏与断点仍与预览一致。若期间其他设备更新了阅读进度，请重新预览。原目录还在、新目录已入库、文件集合不同或存在歧义时停止。命令不移动原件。提交后核对新目录与续读，再做缺失预览。若缓存清理跳过，先检查 SQLite 写权限，再执行 `npm run cache:clear`。若只是更换盘符，请按[书库路径迁移](书库路径迁移.md)处理。

### 目录整理

书库只扫描 `漫画名/original/章节名/图片`。容器名固定为小写 `original`，只有一章也要保留章节文件夹。非图片说明文件可以保留。不要把备份、下载暂存或其他目录放在书库内。

```text
漫画库/
  [作者] 作品/
    original/
      第1話/
        0001.jpg
      番外/
        0001.webp
```

已有书库升级时，请按以下顺序操作。

1. 停止后端、下载和其他维护任务，分别备份原件与 SQLite。确认使用**新版**整理命令，旧版会拆掉 `original`。
2. 先执行下方预览。整理会在漫画目录内新建 `original`，原样迁入章节。漫画根散图迁入 `original/默认`，沿用原有章名以便同步复用 ID。已符合规范的书不变。
3. 混合结构、大小写错误、链接、多层嵌套、空漫画文件夹或已有同名目标须先人工处理。移出不属于书库的目录。`original` 直属散图需按实际章名建目录后放入。再次预览无冲突后才执行实际整理。
4. 整理只移动文件，此时旧索引尚未更新。运行 `npm run comics:preview-missing`，如出现非预期缺失，先核对原件和挂载。确认后使用本次确认码同步，再运行 `npm run comics:health`。核对封面、章节顺序、收藏和断点后再启动服务。路径变更可能使已缓存的离线图片需要重新下载。
5. 文件移动和数据库同步没有跨资源事务。中断后先核对已移动的目录，禁止用旧版整理命令回退。需要恢复时停写，并将原件和数据库一起恢复到同一备份时点。

`comics:organize` 的参数示例（同一个命令，不是额外入口）：

```powershell
# 预览配置的漫画库，不修改文件
npm run comics:organize -- --dry-run

# 预览单个漫画
npm run comics:organize -- --comic "<漫画目录>" --dry-run

# 预览指定漫画库；--root 与 --comic 互斥
npm run comics:organize -- --root "<漫画库>" --dry-run
```

去掉 `--dry-run` 即实际执行整理。只读模式只允许预览。

整理不会合并或清空已有 `original`。单本出错后继续其余漫画，最终返回非零状态，已完成的移动不自动回滚。同步不物理清理失效的历史章节或图片索引。

## 本地维护互斥

数据库维护、独立扫描和目录整理默认共用 `backend/data/maintenance.lock`。所有协作入口须使用同一锁目录，可通过 `COMIC_MAINTENANCE_LOCK_DIR` 指定。锁被占用时命令会退出。若强制退出后锁文件残留，先停止全部维护任务和后端，核对锁内 PID 并确认进程已退出，再手动移除对应文件。请勿仅凭文件时间判断锁已失效。

同步在扫描之前取得本地锁，持有到导入、保存快照和缓存收尾完成。初始化、缺失预览、健康检查、单本改名和排序修复共用这把锁。不同工作副本使用同一数据库或书库时，必须指向同一锁目录。`setup` 在初始化和同步之间会重新获取锁。

SQLite 开启 WAL，写入使用短事务。图片按最多 200 条一批提交，最后一批同时整理章节目录。缺失与恢复统一放在最后的独立事务中。章节排序按漫画提交，单本改名在同一事务内更新标题、封面和图片索引。中途失败时已提交的批次仍然保留，请先核对结果再重试。

每批维护写入都会在事务内更新缓存代际。主服务读取缓存时会核对数据库身份和代际，独立命令行的提交也能让旧缓存失效。日常同步无需额外执行清缓存命令。

## 后端服务与排错

### 启动与端口

启动不隐式执行 stop，不自动结束占用进程或切换端口。只有实际监听成功后才打印
启动成功；端口占用会报告端口和 EADDRINUSE，请确认占用者后手动停止旧服务，
或修改 PORT 后重试。其他监听错误也报告错误码和系统调用信息，并以失败状态退出。

从 `backend/` 启动服务或执行维护命令时，Node.js 使用 `process.loadEnvFile()` 读取当前工作目录的 `.env`，进程中已有的变量优先。若所需变量均已由系统提供，可省略该文件。文件存在但无法读取时，请检查路径和访问权限。路径含空格或 `#` 时请加引号，例如 `COMIC_ROOT='E:/Comic Books #1'`。

在 `backend/.env` 设置 `PORT=8888` 和 `COMIC_ROOT`，再核对 `COMIC_DB_PATH`。端口只接受 1 至 65535 的十进制整数，允许前导零。空白、空串、`1e3` 和 `8888abc` 均无效。SQLite 与 Keyv 无需额外配置数据库或缓存端口。
Windows 的 `npm run dev` 使用 `--watch-path=src`，修改 `src` 内文件会重启服务，更新依赖或 `package.json` 后请手动重启。其他平台使用 `--watch`，仅入口和已加载的模块变化会触发重启。各平台修改 `.env` 后都需手动重启。维护任务运行时避免修改监听范围内的文件。
服务子进程失败后，Node.js 监视器可能仍在等待文件变更。
监视器存活不代表后端已启动，可访问 `/api/ready` 确认。`npm run start` 的启动失败也会返回失败；但控制台中断
可能同时作用于 npm 和服务子进程，两者的退出状态不一定相同，详见下表。

`npm run stop` 只在手动执行时生效：Windows 精确匹配本地 TCP 监听端口并使用
`taskkill /F` 强制结束进程，查询或结束失败时返回失败；它可能终止非本项目进程，
执行前须确认占用者。其他平台提示跳过并成功返回，需自行停止旧服务；脚本历史输出
中的“自动端口清理”不表示 dev 会调用它。

### 正常停机与平台边界

后端收到 SIGINT/SIGTERM（Windows 另支持 SIGBREAK）后，先停止接收新连接，
已接收的 HTTP 请求和维护任务最多等待 10 秒。
已有连接上晚到的新请求收到标准结构的 503，不进入业务处理。随后关闭 SQLite 连接和进程内缓存，连接与任务收尾最多再等待 5 秒。正常完成退出 0，超时或清理失败退出 1。
重复信号不重复清理。

| 入口 | 停机时要检查的事项 |
| --- | --- |
| 直接运行 Node | Windows 控制台的 Ctrl+C 和 Ctrl+Break 分别对应 SIGINT 和 SIGBREAK。进程管理器应给服务至少 15 秒并预留调度时间 |
| Windows `npm run start` | 核对服务收尾日志。npm 外层退出码可能与服务不同，特殊终端也可能不交付控制台事件 |
| Windows `npm run dev` | 文件变更触发的进程重启可能跳过异步清理。写入类维护任务运行时避免修改源码 |
| Linux `npm run dev` | 文件变更触发重启时，检查旧进程的 SIGTERM 收尾日志和新进程的监听日志 |
| `npm run stop` 或外部强杀 | 不保证清理，先确认进程身份 |

Windows 隔离控制台已验证系统事件交付。其他平台、进程管理器和实际数据库的收尾行为需在对应环境单独验证。

### 存活与数据库就绪

| 接口 | 用途与结果 |
| --- | --- |
| `GET /api/health` | 保留 Flutter 服务器身份检查；200 与 `data.status="ok"`，不访问数据库 |
| `GET /api/ready` | 执行轻量 `SELECT 1`；成功为200与 `data.status="ready"`，失败或超过1.5秒为503、固定中文消息与 `data=null` |

两个接口都使用标准 code/message/data 结构并禁止缓存；调试页常用接口目录可找到它们。
手动查询运行中的服务时可使用 `curl.exe -i http://localhost:<端口>/api/health` 或
`curl.exe -i http://localhost:<端口>/api/ready`，把 `<端口>` 替换为实际配置。
ready 会访问配置的数据库，仅在明确需要探测该服务时调用。

并发就绪请求共享一次探测，1.5秒只限制响应等待，不代表SQL已取消；底层查询未结束时
后续请求继续返回未就绪，不启动更多SQL。查询真正结束后可再次探测，恢复不需要重启进程。
就绪探测不依赖 Keyv 缓存，也不检查业务写权限和漫画文件。只读模式同样可以就绪。
不要将ready的503直接解释为进程死亡或配置无条件重启策略。

### 进程级异常退出

`uncaughtException`（未捕获异常）与 `unhandledRejection`（无人处理的 Promise 拒绝）
触发致命退出。服务会尽力停止监听、断开 HTTP、终止本实例维护子进程，随后退出 1。不会等待正常停机的 10+5 秒预算。即使正在正常
停机或处理启动失败，致命异常仍会立即转为失败退出。

致命日志仅含事件类别和进程号。结合[本地日志](本地日志与排错.md)和进程状态排查。普通业务错误、就绪检查返回 503 或 缓存降级不会触发致命退出。异常退出不保证回滚写入或清理临时文件。服务不会自动重启。

## 参数校验与错误输入

HTTP 请求见[输入约束](API字段与响应标准.md#输入约束)。命令行参数错误通常在实际操作前报错，全局配置错误可能更早触发。未明确指定预览的维护命令可能直接改动数据。

| 配置或命令 | 允许的输入 |
| --- | --- |
| 数值环境变量 | 仅未设置时取默认值。整数不接受空白、空串、指数或尾缀。端口见[启动与端口](#启动与端口) |
| `COMIC_DB_READ_ONLY` | `0` 可写（默认），`1` 只读 |
| `IMAGE_MAX_CONCURRENT_READS` | 正安全整数，默认 1 |
| `stop`、`db:init`、独立扫描、`comics:preview-missing`、`comics:fix-chapter-order` | 不接受任何参数，包括 `--dry-run` |
| `comics:sync` | 无参数或一组 `--confirm-missing` 后接 64 位小写十六进制校验码，不能用等号连接。详见[缺失预览与同步](#缺失预览与同步) |
| `comics:organize` | 支持 `--dry-run`。`--root` 与 `--comic` 互斥且各自不可重复 |
| `cache:clear` | 只接受可选的 `--optional` |

## 项目技能与聊天命令

从仓库根目录打开项目。以下命令在 Codex 聊天框中输入。新会话未发现项目技能时，可直接按链接中的说明操作。

| 入口 | 用途 |
| --- | --- |
| `$comic-workflow <任务>` | [从需求到任务 PR](../.agents/skills/comic-workflow/SKILL.md)，包括规范同步、验证与提交 |
| `$comic-release 评估当前 PR` | [评估版本影响](../.agents/skills/comic-release/SKILL.md)，只报告建议 |
| `$comic-release 准备 X.Y.Z 更新说明` | 在当前任务分支准备版本，沿用同一个 PR |
| `$comic-release 核对 X.Y.Z` | 核对合并后的 CI、标签和正式资产，手动重试需另行授权 |

在终端操作时，直接使用 PowerShell [检查版本](#改完代码后检查版本)或[准备发版](#powershell-手动发版)。
[仓库工作约定](../AGENTS.md)对所有入口都生效。每次提交前检查版本，由用户合并任务 PR，升版后由 CI 自动发布。

### 可选的 Compound Engineering

已核对的[正式版](https://github.com/EveryInc/compound-engineering-plugin/releases/tag/compound-engineering-v3.43.0)为 3.43.0。
插件安装在本机 Codex 用户环境，其他项目也能看到。仅使用项目技能时可跳过安装。
首次安装可在 PowerShell 执行以下命令，已有同名市场时先核对来源和版本。

```powershell
codex plugin marketplace list
codex plugin marketplace add EveryInc/compound-engineering-plugin --ref compound-engineering-v3.43.0
codex plugin add compound-engineering@compound-engineering-plugin
```

重新打开 Codex，在项目中输入 `$` 查看技能。根据[开发规范](../specs/development.convention.md)选择
`ce-brainstorm`、`ce-plan`、`ce-doc-review`、`ce-debug` 和 `ce-code-review`。
例如只想排查故障时，可以说明“只诊断阅读进度冲突，给出复现条件和证据，不修改文件或提交”。

[共享配置](../.compound-engineering/config.yaml)将计划和经验文档放到 `docs/changes/` 下，
默认关闭跨模型评审、外部实现引擎、PR 自动跟进和教学段落。
本地 `config.local.yaml` 可覆盖普通选项，`docs_root` 只读共享配置。配置不限制所有插件操作，
勿使用插件自动提交或发布。升级前复核插件的写入、提交和 PR 行为。

单独调整 `.agents/skills/` 或 `.compound-engineering/` 会触发三端 CI。
仅改开发工具且不升版时，在 PR 正文单独写明原因，例如 `无需发版：仅更新开发工具，三端交付行为不变`。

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

## 合并前检查

在已创建 PR 的任务分支上，从仓库根目录核对合并状态、工作流检查和 GitHub 规则集要求的必需检查。

```powershell
gh pr view --json baseRefName,headRefName,mergeStateStatus
gh pr checks
gh pr checks --required
```

`design-check` 按[改动范围](../specs/project-layout.convention.md#主分支保护与-ci)决定是否安装依赖并构建。仅改原型时，Flutter 和后端跳过项目检查，版本核对和 `web-check` 仍会运行。可按[原型检查命令](../design/README.md#持续集成)在本地复现。
排查范围判断时，在根目录用 PowerShell 7 运行 `./.github/scripts/test-ci-scope.ps1`。脚本在临时 Git 仓库中验证路径分类、文件移动和 PR 合并基准。

工作流和 GitHub 规则集分别维护。若 `gh pr checks` 已有 `design-check`，但 `--required` 未列出它，需在首次成功运行后将 GitHub Actions 提供的 `design-check` 加入 [main 规则集](https://github.com/100110001/Comic/rules/31040058)，保留原有三项和严格同步要求。

| 看到的情况 | 处理方式 |
| --- | --- |
| 任务分支落后于 `main`（`BEHIND`） | 将最新 `origin/main` 同步到原任务分支，处理冲突并[复核版本](#改完代码后检查版本)。更新同一 PR，等待新检查通过 |
| `check`、`backend-check`、`web-check` 或 `design-check` 未完成或失败 | 等待运行结束或打开失败作业查看日志，修复后重新验证并推送任务分支。纯文档 PR 也需要四个状态 |
| 任务分支已同步且四个检查都通过 | 由用户审核合并。PR 阶段的 `publish` 显示跳过是正常情况 |

合并后，主分支 CI 会对实际合并提交重新检查。只有版本递增且四个作业均成功时才进入自动发布。
详见[主分支保护](../AGENTS.md#主分支保护)和[发布流程](../specs/versioning.convention.md#发布流程)。

## PowerShell 手动发版

在当前任务分支从仓库根目录执行。脚本写入发布文件并提交，不创建标签。先提交任务代码，确保暂存区和已跟踪文件干净。每个 PR 只升一次版本，后续提交需复核更新说明。若其他 PR 已升版，先同步主分支并重新核算版本和构建号。

用户要求暂缓时保留当前版本，在 PR 正文单独一行写 `暂缓发版：具体原因`。交付文件变更但无需发版时写 `无需发版：具体原因`。将占位文字换成实际原因。纯文档、测试、CI 和工具改动通常直接通过。编辑正文会重新检查。

```powershell
git fetch origin main
./scripts/check-version.ps1 -BaseRef origin/main -Committed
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
git push -u origin HEAD
# 按模板创建或更新当前任务 PR，目标为 main
```

用户合并后，主分支 CI 对照本次推送前的版本检查 `releaseFrom`、构建号和发布清单。四项检查通过后，`publish` 调用 `Release`，确认合并提交与正式版本基线，创建该提交的标签并继续构建。无需手动推送标签。创建标签前失败时，排除问题后重跑原主分支 CI 的失败任务。

GitHub Actions 的 `Release` 工作流将 `comic-setup.exe`、`app-release.apk`、`comic-web.zip`、`comic-backend.zip` 和 `update.json`
上传到草稿 Release，重新下载核验后才发布并设为 latest。推送标签只是触发构建，
五个资产就绪且正式发布才算完成。失败草稿可重试，正式 Release 禁止覆盖。

现有标签构建失败时，将流程修复合并到 `main` 后手动重试，无需删除或重推标签：

```powershell
gh workflow run release.yml --ref main -f tag=v1.2.2
```

也可在 GitHub Actions 的 `Release` → `Run workflow` 中选择 `main`，填写 `tag`。
发布工具使用主分支版本，应用及发布文件固定使用原标签提交；上一版本从已正式发布的
稳定 Release 中按版本数值选择，不依赖标签祖先关系。已公布的目标或有更高正式版本时拒绝重试。

每次升版都要[复核最低支持版本](../specs/versioning.convention.md#每次改动的版本评估)。在 PR 中写明原值、目标值和依据。保持兼容时省略两个最低版本参数，脚本沿用根目录 `version.json` 的值。提高门槛须先取得用户明确授权，再传入目标值和原因。以下只演示不兼容版本的发版参数。

```powershell
.\scripts\release.ps1 -Version 2.0.0 -ChangeType major -CompatibilityNotes "旧协议不兼容" -Notes "升级接口" -MinimumSupportedVersion 2.0.0 -MinimumSupportReason "停止支持旧协议"
```


部署时先验证五个资产可用。兼容升级可先部署后端和管理端，再安排客户端升级。下线旧接口时，先更新管理端、提供新版客户端下载，再切换后端，详见[分批升级](../web/README.md#分批升级)。无版本头的旧程序在首次启用非零门槛后会被拦截。

- 解压 `comic-backend.zip`，准备 Node.js 24.24.0、pnpm 10.24.0、环境变量、数据库及书库挂载。在解压目录执行 `pnpm install --prod --frozen-lockfile` 后运行 `npm start`。此包只带编译产物和运行所需文件，配置需单独准备。数据库初始化使用 `node dist/db/init.js`，初始化前请备份。
- 解压 `comic-web.zip` 到站点根目录，配置前端路由回退及 `/api`、`/static` 转发。入口与资源就绪后再公开 `version.json`。
- 后端默认使用内置版本。如需外部启动检查，将已核验的统一 `update.json` 保存到部署目录，并将 `COMIC_BACKEND_VERSION_FILE` 指向该文件。
