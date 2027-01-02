---
status: complete
scope: convention
---

# 项目目录与协作边界

## 职责

规定仓库根目录、Flutter 阅读器、客户端交互原型、Node.js 后端和 Web 管理端的职责边界，以及开发、CI、发版和文档的统一入口。

## 规则

- `web/` 是独立 React 管理端工程，命令从该目录执行，依赖使用独立 pnpm 锁文件。
  提供漫画列表、浏览器导入、任务队列、备份、运行总览、请求缓存、API 调试与[书库维护](maintenance-tasks.spec.md)，React Router 负责页面路由。后端
  只提供 API 与图片，管理端独立托管。Web 边界见 `web-frontend.spec.md`。
- Web 本地门禁为 `pnpm run lint` 与 `pnpm run build`，不替代既有五项门禁。
  CI 新增独立 `web-check`，在现有 push/PR 触发条件下始终执行冻结安装、检查与构建；
  并验证构建资源完整、不含源码映射；既有 app/backend 差异判断保持原有逻辑。
  后端构建、测试与运行不依赖管理端产物。Flutter Release 不负责后端或管理端部署。
- Web lint 使用 Oxfmt、Oxlint（含 React Hooks、TypeScript 和可访问性规则）与
  `tsc --noEmit`，fix 先执行 Oxlint 自动修复再格式化。页面放在 pages，公共布局与
  交互组件放在 components，快照类型、接口目录及轮询逻辑放在 lib；ui 组件保留
  官方 shadcn 源码并统一使用本地 cn，不引入额外同名依赖。

- [`design/`](../design/README.md) 是与 `app/`、`web/` 并列的 React、TypeScript 和 Vite 工程，
  供 Windows 与 Android 客户端[设计和验收](development.convention.md#flutter-客户端设计先行)使用。
  在该目录用独立的 pnpm 锁文件安装依赖并运行预览、检查和构建。浏览器仅承载这两种预览。
  原型使用本地样图和模拟数据，可复用客户端字体、图标及仓库版本信息，不连接业务数据库或漫画服务。
  三端运行、构建和发布均不依赖原型产物。
- `app/` 是完整 Flutter 项目，包含源码、测试、平台工程、依赖清单、Flutter
  工具元数据和 Windows 安装器。Flutter、Dart 与 Inno Setup 命令均从该目录执行。
- 仅 Windows 构建 `cnativeapi`，按窗口、托盘、菜单和图标所需模块编译。新增原生调用时同步核对
  `app/pubspec.yaml` 中的平台和模块范围。Visual Studio 的 `flutter_assemble` 沿用调用方的
  `PATH`，使同一终端的调试构建和测试可以复用原生库缓存；其他 C++ 目标沿用工具链默认设置。
- `backend/` 是独立 Node.js 后端项目，其依赖、构建、数据库和内容维护命令均从
  该目录执行。
- 后端业务接口统一采用 Router → Controller → Service：`routes/` 注册路径、挂载
  子路由并编排校验/缓存中间件；`controllers/` 读取 HTTP 参数、校验、设置响应头、
  发送文件、转换业务结果与错误；业务 `services/` 查询和写入数据、检查文件、管理
  缓存及编排任务，不接收 Hono 请求/响应，也不反向引用路由或控制器。
- 漫画读写、章节图片、最近阅读、收藏作者、数据库就绪检查、后台快照和维护任务由业务服务处理。`GET /` 返回服务信息，`GET /api/health` 返回存活与版本信息，两者直接由控制器生成 JSON，无需查询数据库或缓存。
- 静态文件中间件和应用装配位于 `app.ts`。`services/request-monitor.ts` 同时提供 HTTP 观测中间件，是服务层不接收 Hono 对象的例外。
- 控制器保留原输入解析和错误映射；详情校验仍在缓存之前，随机专用路由仍在
  /:id 之前注册。业务失败以 ServiceError 的原因区分，由控制器决定 HTTP 状态；
  已处理的依赖异常保持对应接口原有映射；转交 Hono 错误链的剩余失败由应用末尾
  请求错误中间件兜底。读写使用 Drizzle 或参数化 SQLite 语句。
- 路由首个处理器在业务校验和缓存前捕获[观测模板](backend-observability.spec.md#公开契约)。调整挂载路径时同步更新固定前缀，保持正文解析和缓存身份不变。
- Hono 在 API 版本校验后限制正文为 100 KiB，再解析 JSON 或表单。进度 PUT 的 `chapterId`、`pageNumber`、`imageId`、`expectedRevision` 保留数字原文中的指数写法，交给字段校验拒绝。重复 JSON 键取最后一个值。
- 正文解析失败和大小超限分别返回固定中文消息、code=1/data=null 的 400/413，不暴露
  正文及解析堆栈。其他错误进入请求级兜底，保留有效框架状态，不统一伪装成参数错误。
- 请求级兜底只处理 Hono 转交的错误：未发头时固定中文 code=1/data=null 响应并
  no-store；状态从有限原型链数据属性读取，有效400—599保留，其余500，不执行getter。
  清除旧内容及缓存实体头后发送JSON，仅416保留格式正确的Content-Range。
- 响应已发头时记录安全日志并终止未完成连接，不追加JSON、不将原异常交给默认处理器；
  已断开的响应不再写入。落空404、业务自有错误处理、进程级致命退出策略保持不变。
- 数据修改与缓存失效都在业务服务中按原顺序执行，失效完成后才返回成功结果。
- 控制器传递服务端请求 ID，服务层仅接收明确的标识字符串。共享后台任务不绑定单次请求。错误字段、脱敏及日志失败处理遵循[后端观测规范](backend-observability.spec.md#请求关联与日志)。
- 读取接口的缓存中间件仍由路由编排。共用查询每次返回新的构造器，不共享可变查询。
- 控制器在业务读取前校验章节 ID 和 `dimensions`，章节 ID 合法且指定 `dimensions` 时设置 `no-store`。章节服务负责图片归属检查与尺寸补齐，缓存结果确定后立即通知控制器记录 `cacheOutcome`，响应发送后才启动剩余尺寸补齐。详见[接口契约](api-contracts.spec.md#章节图片参数)。
- readiness 与基础观测采样均复用既有单例，不在控制器创建新实例。
- 打开目录的漫画服务查询未删除漫画并编排目录解析与打开；底层
  services/comic-directory.ts 继续负责路径安全检查与系统调用。文件发送和
  headersSent 判断留在控制器，不将 HTTP 对象传进服务。
- 后端维护命令按 `db:*`、`comics:*`、`cache:*` 分组，直接调用对应脚本，不保留
  无分组的旧名称别名。`setup` 组合数据库初始化和 `comics:sync`；日常同步合并扫描、
  导入、可选清缓存，`comics:organize` 独立整理磁盘，不纳入同步。
  `comics:preview-missing` 独立执行只读缺失预览，不调用导入或写入扫描结果。
- 后端服务和需要配置的独立命令通过 `process.loadEnvFile()` 读取当前工作目录的 `.env`，不覆盖已有进程变量。文件缺失时继续校验所需配置，其他读取错误中止启动。服务在版本检查前加载配置。
- 服务入口要求 `PORT` 和 `COMIC_ROOT`。端口只接受完整 ASCII 十进制数字，范围 1—65535，允许前导零。配置模块在未指定端口时默认 8888。错误不回显输入。只提交 `.env.example`，本机 `.env` 不跟踪。
- 书库遵循[本机书库存储](backend-storage.convention.md)。后端包包含当前源码对应的编译产物、包清单、锁文件、迁移 SQL 与日志。开发用结构快照留在仓库，本机数据和配置不打包。
- 后端启动不隐式执行 stop、不结束占用端口的进程、不自动切换端口。只有实际监听
  成功才报告启动成功；端口占用报告端口、EADDRINUSE 和中文处理提示，由用户确认
  占用者后手动停止旧服务或修改 PORT。其他监听错误也报告端口及错误码、系统调用，
  不输出可能包含配置凭据的原始错误对象。
- 启动失败释放 Keyv 和 SQLite 资源；清理最多等待 5 秒，以状态码 1
  退出，清理报错或挂起不能使失败实例永久存活。此规则不改变正常运行期的停机机制。
- `npm run dev` 通过 `src/scripts/dev.ts` 启动 Node 监视器并保留重启日志。Windows 使用 `--watch-path=src`，只监视源码目录，避免依赖目录变化中断维护任务。其他平台保留 `--watch`，监视入口和已加载的模块。
  服务子进程失败后监视器可能仍等待代码变更。监视器存活不代表
  服务启动成功。start 通过 npm 启动服务；服务进程与 npm 包装层的退出状态须区分，
  控制台中断可能同时作用于两者，不能据 npm 退出码反推服务是否完成收尾。
- 服务先检查版本，再加载应用并验证 SQLite 连接。打开存储时启用请求级同步查询观测。依赖由 pnpm 锁定，SQLite 驱动随 Node.js 提供。开发和生产安装均须验证实际 SQLite 读写。
- 后端收到 SIGINT、SIGTERM，或 Windows SIGBREAK 后幂等停机：停止接受新连接，
  已有连接上新到达的请求返回不缓存的 503，保留 code/message/data 响应结构。
  已接收 HTTP 请求（含等待或传输中的原图）与维护任务最多等待 10 秒；期间保持
  数据库与缓存 可用。截止后断开剩余 HTTP 连接，再给连接
  和任务收尾最多 5 秒。正常收尾退出 0，超时或清理失败退出 1，不承诺回滚已提交写入。
- 初始化期间收到停机信号也不再继续监听；启动失败仍使用独立的 5 秒清理流程。
  非 Windows 仍支持外部发送的 SIGUSR2，成功收尾后恢复该信号退出语义。
- 信号收尾不适用于强制终止。Windows 上开发监视器重启服务时可能跳过异步清理，
  手动 stop、任务管理器强杀等也不能保证 JavaScript 清理执行。正常停机实现不改变
  监视器行为，平台信号交付与隔离处理路径的验证范围见命令文档。
- 已安装的进程级处理器收到 uncaughtException 或 unhandledRejection 后，不恢复业务
  执行，也不等待正常停机预算；同步尽力关闭监听与 HTTP 连接、终止自有维护子进程、
  关闭数据库，然后退出 1。即使已处于启动失败或正常停机收尾中，也不能忽略致命异常。
- 致命日志仅写固定事件类别和 PID，不读取或输出异常对象、reason、message、stack；
  日志失败与各项释放抛错独立防护，不阻止其余动作和最终退出。不等待异步数据库销毁、
  请求或文件操作，不保证其完成或回滚。
- 已捕获业务错误、ready 失败及 缓存降级不触发致命退出；服务不自行重启。
  该处理器不承诺覆盖注册前的依赖加载失败、V8/原生崩溃、内存耗尽或外部强杀。
- stop 是显式手动强制终止命令：Windows 精确匹配本地 TCP 监听端口、去重进程 ID，
  使用 taskkill /F，不核实进程身份，可能结束非本项目进程，执行前须确认占用者；
  查询或结束进程失败时返回失败。其他平台提示跳过并成功返回，需自行停止旧服务。
  加载后的捕获失败以 maintenance.stop 记录安全错误码及固定提示，日志失败仍保留退出码1；不打印原异常对象。taskkill 继承输出不属于该脱敏保证。
- 本地日志目录不入库、不作为业务备份或 HTTP 静态资源。目录配置、轮转、缓冲和并行写入边界见[后端观测规范](backend-observability.spec.md#请求关联与日志)。
- 后端 lint、fix、test 分别负责代码检查、自动修复和测试。`npm run lint` 依次执行
  Oxfmt 只读格式检查、Oxlint、`tsc --noEmit` 类型检查和 `types:web:check` 契约校验。任一步失败即停止，不生成 dist、
  不运行测试、不操作漫画数据。`npm run test` 先构建再运行测试，保证使用最新产物；
  测试可启动本机临时 HTTP 服务、操作临时测试文件，不扫描真实漫画库或连接业务数据库。
- fix 先自动修复 lint，再格式化源码；lint 剩余错误或警告使其失败并停止后续格式化。
  修复后仍须执行 lint 和 test；build 保留为独立构建入口，不保留 check、format、format:check、
  lint:fix 等旧质量入口。
- 仓库根目录只承载各项目共享的规范、CI、文档、变更工具、发布协调脚本和发布
  元数据，不同时充当某个项目的构建根目录。

### 主分支保护与 CI

- 默认分支 `main` 受 [GitHub 规则集](https://github.com/100110001/Comic/rules/31040058)保护。
  更新必须通过 PR，禁止删除和强制推送，无绕过者。合并采用严格模式，任务分支必须包含
  最新 `main`，且 GitHub Actions 提供的 `check`、`backend-check`、`web-check` 和 `design-check` 都须通过。
  `publish` 仅在合并后满足[发布条件](versioning.convention.md#发布流程)时运行。
- [CI 工作流](../.github/workflows/ci.yml)在 PR 创建、更新分支、重新打开或编辑时运行，
  合并后由 `main` 的推送事件再次触发，对实际合并提交重新检查。
- 四个作业始终生成状态。`check` 始终核对版本，`web-check` 始终完整执行。
  [范围脚本](../.github/scripts/ci-scope.ps1)按下表决定其余步骤，混合改动取并集。
  无关作业仅跳过环境准备和项目检查，保留检出和范围判断，不用顶层路径过滤省略状态。

| 改动范围 | Flutter | 后端 | 原型 |
| --- | --- | --- | --- |
| `design/`，含原型文档和锁文件 | 跳过 | 跳过 | 执行 |
| `app/assets/fonts/`、`app/web/icons/` | 执行 | 跳过 | 执行 |
| `app/` 其他路径 | 执行 | 跳过 | 跳过 |
| `backend/` | 跳过 | 执行 | 跳过 |
| `web/` | 执行 | 执行 | 跳过 |
| 根级 `Readme.md`（不区分大小写）、`AGENTS.md`、`CHANGELOG.md`，以及 `docs/`、`specs/`、`.claude/` 下的 Markdown | 跳过 | 跳过 | 跳过 |
| 根级 `version.json`、CI、其他共享配置和未知路径 | 执行 | 执行 | 执行 |

- PR 比较测试合并提交与其第一父提交，push 比较推送前后差异。移动文件同时计入来源和目标项目。
  首次推送没有基准时执行全部检查。无法取得基准或读取差异时检查失败。
- `design-check` 命中检查范围时先在临时 Git 仓库中[验证范围判断](../.github/scripts/test-ci-scope.ps1)。
  在 Windows 上使用 Node.js 24.24.0 和 pnpm 10.24.0，以 `design/pnpm-lock.yaml`
  为缓存依据，从 `design/` 执行 `pnpm install --frozen-lockfile`、`pnpm run lint`、`pnpm run build`。
  构建验证原型和共用资源能否打包。Windows 与 Android 交互仍按[设计先行流程](development.convention.md#flutter-客户端设计先行)验收。
- Flutter CI 固定使用 3.50.4，在 Linux 上从 `app/` 执行依赖恢复、`lib/` 与 `test/` 的只读
  格式检查、静态分析（包含 `flutter_lints`）和测试；格式或分析问题使检查失败。
- 后端 CI 独立使用 Node.js 24.24.0、pnpm 10.24.0，从 `backend/` 按
  `pnpm-lock.yaml` 冻结恢复依赖，分别执行 `pnpm run lint` 和 `pnpm run test`，与本地使用相同完整门禁；
  lint 的错误和警告均使检查失败。CI 不执行会修改源码的 fix。
- 后端 lint 与 fix 均在 `src/` 下运行 Oxlint 和 Oxfmt。启用 TypeScript、Oxc 和正确性规则，禁止显式 any。警告使检查失败。TypeScript 文件按 LF 检出。
- 管理端与后端直接依赖同一版本的 TypeScript 7，使用 `tsc` 检查类型。后端使用 `typescript/sync` 和 `typescript/ast` 分析 API 契约，Node.js 直接运行开发服务和源码脚本。后端使用 ES 模块，相对导入写明 `.ts` 扩展名，纯类型导入标明 `type`。仅使用可擦除的 TypeScript 语法，`tsc` 构建时将相对路径中的 `.ts` 改写为 `.js`。

### 发布与仓库文件

- 根级 `scripts/release.ps1` 维护根目录 `version.json`，同步三端版本、安装器版本、根级更新清单、更新日志、
  在任务分支提交发布声明。主分支四项检查成功后由 CI 给实际合并提交打标签并调用发布工作流。
  Flutter 与安装器构建在 `app/` 内完成。
- 版本分级、兼容性记录与最低支持版本统一见 `specs/versioning.convention.md`。
  准备脚本要求变更级别和兼容性说明，递增构建号；`scripts/validate-release.ps1`
  核对发布文件，`scripts/test-release.ps1` 只在临时仓库验证流程。
- Android 构建使用 Gradle 9.5.0 和 Android Gradle 插件 9.3.1，启用内置 Kotlin，Java 和 Kotlin 的目标版本均为 17。跟踪 Gradle 包装器的版本配置，开发与 CI 使用相同版本。
- Windows 本地调试 Android 时允许使用其他盘上的 Pub 缓存。Android 库插件目录与工程根目录跨盘时，仅对这些插件关闭 Kotlin 增量编译，应用和同盘插件沿用默认设置。
- Windows 发布工作流将 Pub 缓存放在工作区的 `.pub-cache`，使插件源码与 Android 工程位于同一磁盘，避免 Kotlin 增量编译计算相对路径时失败。
- Android debug 构建使用独立应用 ID `com.example.comic.debug`，桌面名称为 `Comic Dev`，版本名保留 `X.Y.Z` 以支持手动检查更新。它与正式版 `com.example.comic`（桌面名称 `comic`）可同时安装，应用私有数据互相隔离。
- Android release 构建使用持久保存的固定发布密钥，本地与 CI 采用同一份签名。缺少
  密钥、密码、别名或密钥文件时停止发布，不回退调试签名；debug 开发不依赖发布密钥。
- 签名密钥与凭据不进入版本控制；CI 从 GitHub Actions Secrets 恢复临时密钥，
  成功或失败均清理临时文件。维护者须独立备份密钥和密码，后续发布复用。
- GitHub Release 对外提供 `comic-setup.exe` 和 `app-release.apk`；仓库内部目录调整
  不改变资产名称和更新清单中的公开下载地址。
- 另提供 `comic-web.zip`、`comic-backend.zip` 与统一更新清单 `update.json`。CI 在草稿上传后重新下载核验，
  核对清单和安装包哈希后才正式发布并设为 latest；已正式发布的版本禁止覆盖。
- Flutter 构建产物留在 `app/` 内并由 Git 忽略。仓库跟踪 `app/installer.iss`，
  发布时由 Inno Setup 根据当次 Windows 构建生成 `app/installer/comic-setup.exe`。
  `app/installer/` 仅存放本机构建输出，正式安装包从 GitHub Release 下载。
- 项目自有的人类可读文档只使用中文，不为同一内容维护英文副本。代码标识、路径、
  命令和外部专有名词保留原文。规范格式与任务流程见[开发与规范维护](development.convention.md)。
- `.agents/skills/` 存放项目开发与发版入口，`.compound-engineering/` 只跟踪共享配置。
  外部插件由开发环境按需安装，不纳入三端依赖。新增工具路径沿用原有 CI 范围和版本检查规则。

## 说明

- 根目录是 `scripts/release.ps1` 的调用入口；该脚本负责在仓库级文件与应用级文件
  之间协调发版。
- 应用内部路径以 `app/` 为项目根；例如 Flutter asset key 和平台工程相对路径不含
  仓库级 `app/` 前缀。

## 参数边界与维护入口

- 请求上下文中间件在 CORS、正文解析、缓存与路由前建立[请求关联 ID](backend-observability.spec.md#请求关联与日志)并捕获日志路径。关联 ID 不进入响应正文。

- 业务 HTTP 输入在 Controller 或路由编排的校验中间件使用 Zod；缓存和业务共用规范化值。
  Service 继续验证数据归属、存在性和文件来源，不用输入 schema 替代业务约束。
- 无输入的接口不添加空 schema。普通接口忽略未使用的查询参数和正文属性，创建维护任务时[严格拒绝额外字段](maintenance-tasks.spec.md#接口与访问)。静态路径和文件代际参数由文件处理中间件处理，不施加全局数字校验。
- stop、db:init、comics:fix-chapter-order、独立 scan 不接受额外命令参数；
  包括 --dry-run 在内的未知参数在实际操作前失败，不能被静默忽略。`comics:preview-missing` 不接受参数。
  `comics:sync` 可选传入一组 `--confirm-missing` 和校验码，详见[导入流程](import-pipeline.spec.md)。
- organize 拒绝重复 --root 或 --comic，继续拒绝未知参数及互斥目标；重复布尔开关
  仍无额外含义。cache:clear 只接受既有 --optional。CLI 的原默认执行行为不变，未指定
  --dry-run 的操作不会自动成为预览；错误全局配置可能先于用法检查失败。
