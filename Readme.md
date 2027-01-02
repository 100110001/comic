# Comic

Flutter 阅读器支持 Windows、Android 和浏览器。在个人电脑上运行一个后端，手机和电脑就能共享同一份书库、收藏和阅读进度。React 管理端可按需独立运行。

[快速开始](#快速开始) · [项目结构](#项目结构) · [书库初始化与同步](#书库初始化与同步) · [项目命令](docs/commands.md) · [文档与设计规范](docs/README.md) · [更新记录](CHANGELOG.md)

## 功能特性

- **书库浏览与搜索**：首页统一漫画网格，支持随机推荐、最近入库、最近更新、关键字搜索、精确作者作品和组合筛选。
- **连续阅读**：从首页选书后，阅读器按该列表顺序切换上一本／下一本，读完自动接续，整库末尾停止。
- **阅读器**：桌面滚轮/键盘翻页、沉浸式工具栏、图片失败重试、阅读进度记录、自动续章。
- **我的**支持最近阅读、收藏、收藏作者和新章提醒。详情页可管理阅读状态、完成记录、本机收藏夹和标签，核对设备进度冲突。
- **阅读设置**可保存本书偏好和书签。连续阅读支持图内定位。原生端可下载当前章节，从首页顶栏离线阅读。
- **书库管理**支持搜索浏览、[从浏览器选择目录导入](docs/后台维护使用说明.md#从下载目录导入漫画)、进度队列、章节备份与健康检查。已手动改名且尚未同步的单本漫画可用[迁移命令](docs/commands.md#健康检查与单本改名)保留原 ID。
- **设置**：浅色/深色/跟随系统主题、关闭窗口最小化到托盘（Windows）、检查更新（App 内更新）。

## 技术栈

- Flutter（Riverpod 状态管理）
- Node.js + Hono（HTTP 服务）+ Drizzle ORM（数据访问）+ SQLite（本地数据库）+ Keyv（进程内缓存）
- React + TypeScript + React Router + Vite + shadcn/ui（后台管理）
- Inno Setup（Windows 安装包）

## 项目结构

Flutter 阅读器、后端服务和 Web 管理端分别从 `app/`、`backend/` 和 `web/` 启动。

[`design/`](design/README.md) 是独立运行的 React 交互原型，使用本地示例数据，无需启动后端，也不随应用发布。
调整 Flutter 界面时遵循[设计先行流程](specs/development.convention.md#flutter-客户端设计先行)，先在 `design/` 修改并预览 Windows 和 Android 两种布局与交互，用户确认后再更新规范并在 `app/` 实现。
`web/` 只负责管理端界面。

下面只展开 Git 跟踪的主要目录和入口文件。

```text
comic/
├── app/                         Flutter 阅读器
│   ├── lib/                     入口 main.dart、页面、组件与数据服务
│   ├── test/                    阅读器测试
│   ├── android/                 Android 工程与签名配置
│   ├── ios/                     iOS 工程
│   ├── windows/                 Windows 工程
│   ├── web/                     Flutter 阅读器的浏览器入口
│   └── installer.iss            Windows 安装器脚本
├── backend/                     Node.js 与 Hono 服务
│   ├── src/
│   │   ├── server.ts            服务启动入口
│   │   ├── db/                  SQLite 表定义与存储逻辑
│   │   └── scripts/             书库扫描、同步和维护命令
│   ├── drizzle/                 数据库迁移与结构快照
│   └── tests/                   后端测试
├── web/                         React 管理端
│   ├── src/                     入口 main.tsx、页面与组件
│   ├── tests/                   管理端测试
│   └── types.ts                 由后端接口契约生成
├── design/                      Flutter 客户端交互原型（React）
│   ├── src/                     页面、组件、样式和模拟数据
│   ├── README.md                本地预览与示例状态
│   └── 交互对照.md              Windows 和 Android 逐页验收清单
├── docs/                        使用、开发与排错指南
├── specs/                       功能设计与工程约定
├── scripts/                     版本检查、打包与发版脚本
├── releases/update.json         三端更新清单
├── version.json                 统一版本、构建号与最低支持版本
├── CHANGELOG.md                 更新记录
├── .github/                     PR 模板、CI 与发布工作流
├── .agents/skills/              Codex 开发与发版技能
├── .compound-engineering/       可选插件的项目配置
├── AGENTS.md                    仓库协作规则
└── Readme.md                    项目说明与快速开始
```

查阅[文档与设计规范](docs/README.md)，或从[项目技能](docs/commands.md#项目技能与聊天命令)和
[PowerShell 发版说明](docs/commands.md#powershell-手动发版)进入开发流程。
在根目录运行 `git -c core.quotepath=false ls-files` 可查看完整清单。
本机的 `comic.sql`、`backend/data/`、依赖缓存和构建目录不在清单中，清理构建产物时请保留书库数据。

## 快速开始

以下步骤面向本地开发。每个工程从仓库根目录新开一个终端，先启动后端，再按需启动阅读器或管理端。
该服务面向单用户，阅读和收藏接口无需登录，只在本机或可信局域网使用。
工具版本与 CI 对齐，使用 Flutter 3.50.4、Node.js 24.24.0 和 pnpm 10.24.0。

### 1. 启动后端

在仓库根目录打开终端，安装后端依赖。

```bash
cd backend
pnpm install --frozen-lockfile
```

首次配置时将 `backend/.env.example` 复制为 `backend/.env`。把 `COMIC_ROOT` 指向漫画原件目录，`COMIC_DB_PATH` 默认使用 `data/comic.db`。数据库应放在漫画目录外的本机磁盘。换盘或切换目录时先看[书库路径迁移](docs/书库路径迁移.md)。

**从 `comic.sql` 迁移**时，保留仓库根目录的原始导出，在当前终端运行以下两条命令。目标文件必须尚不存在，导入前不要运行 `db:init` 或 `setup`。无需启动旧项目或旧数据库。

```bash
npm run db:import -- ../comic.sql data/comic.db
npm run db:import -- ../comic.sql data/comic.db --verify
```

第一条命令从导出文件创建 SQLite 书库，保留原有 ID、收藏和阅读进度，漫画原件留在原目录。第二条只读核对导入结果。若自定义了数据库路径，两条命令的目标路径都要一起改。核对通过前请暂停写入。可在 `.env` 设置 `COMIC_DB_READ_ONLY=1` 启动服务抽查封面、章节和断点，确认后改回 `0` 并重启。

**从漫画目录新建书库**时，请先按[书库初始化与同步](#书库初始化与同步)操作。已有当前版本的 SQLite 书库时，核对路径后即可直接启动。

```bash
npm run dev
```

后端默认监听 8888 端口。访问[服务信息](http://localhost:8888/)查看后端名称和版本，`/api/health` 检查进程存活，`/api/ready` 检查数据库就绪状态。看漫画只需启动后端和阅读器，无需安装或构建 Web。

### 2. 运行 Flutter 阅读器

在 `app/lib/config.dart` 中将 API 地址设为运行设备能访问的后端地址。

```bash
cd app
flutter pub get
flutter devices
```

按目标平台选择一条命令运行。Windows 桌面使用 `flutter run -d windows`，
浏览器使用 `flutter run -d chrome`，其他设备使用 `flutter run -d <设备 ID>`。

### 3. 运行 Web 管理端

```bash
cd web
pnpm install --frozen-lockfile
pnpm dev
```

打开 [本地管理端](http://127.0.0.1:5173)。开发代理默认连接 `http://127.0.0.1:8888`，
可用 `ADMIN_PROXY_TARGET` 调整。用桌面 Chrome 或 Edge 打开 `/import` 可选择标准目录导入漫画。完整维护功能需设置 `MAINTENANCE_TOKEN`，已设置时选目录也要先连接。同步与章节排序修复需要确认，
目录整理仅提供预览。详见[后台维护使用说明](docs/后台维护使用说明.md)。

## 书库初始化与同步

漫画原件必须使用 `漫画名/original/章节名/图片`，单章也要保留章节目录。例如 `[作者] 作品/original/第1話/0001.jpg`。从旧版升级请先阅读[目录整理与迁移步骤](docs/commands.md#目录整理)。旧目录或混合目录会阻止同步。

以下命令均从 `backend/` 执行。只有从漫画目录新建书库时才需要先初始化再同步。已有导出请按[快速开始](#快速开始)直接导入。升级已有 SQLite 书库前先停写并[备份](docs/commands.md#离线导入与备份)。

| 场景 | 命令 |
| --- | --- |
| 新建空书库 | `npm run db:init` |
| 同步前只读检查可能被标记为缺失的漫画 | `npm run comics:preview-missing` |
| 确认漫画目录完整后首次同步或日常增量更新 | `npm run comics:sync` |
| 仅预览目录整理，不移动文件 | `npm run comics:organize -- --dry-run` |

增量同步复用已有漫画、章节和图片 ID，保留收藏与阅读进度。重新扫描前请勿清空数据表。

完整同步成功后，当前漫画库中缺失的漫画会被软删除并从列表、搜索、收藏和最近
阅读中隐藏，收藏及进度仍保留；原漫画按相同标题和作者放回后再次同步即可恢复。
改名或合并目录形成的新漫画不会自动继承旧条目的收藏及进度。此规则只处理漫画
级缺失，不清理仍存在漫画内部的旧章节、旧图片索引。

漫画库不可读、
扫描或导入失败时不标记缺失；扫描结果为空也会报错停止，需先确认挂载与目录结构。
首次离线时客户端无法获知新的删除状态，联网刷新后生效。

同步前建议先预览缺失项。待新增软删除的漫画超过 10 本或超过导入前可见数量的 20% 时，同步会停止。请先核对目录和挂载状态，详见[缺失预览与同步](docs/commands.md#缺失预览与同步)。

Keyv 缓存随进程退出而释放。若需让运行中的后端忽略旧缓存，可在可写模式运行 `npm run cache:clear` 更新 SQLite 中的缓存版本。详见[命令速查](docs/commands.md#后端终端命令)。

## 检查与部署

| 执行目录 | 本地检查（依次执行） |
| --- | --- |
| `app/` | `dart format --output=none --set-exit-if-changed lib/ test/`、`flutter analyze`、`flutter test` |
| `backend/` | `npm run lint`、`npm run test` |
| `web/` | `pnpm run lint`、`pnpm run build` |
| `design/`（原型或共用资源变化时） | `pnpm run lint`、`pnpm run build` |

后端测试会先构建，再使用临时文件运行，不扫描真实漫画库。依赖升级、自动修复、
客户端打包与发版步骤见[项目命令速查](docs/commands.md)。

`main` 只接受 PR。任务分支须包含最新 `main`，且 `check`、`backend-check`、`web-check`、`design-check`
都通过后才能合并。原型检查[按改动范围执行](specs/project-layout.convention.md#主分支保护与-ci)，
详见[合并前检查](docs/commands.md#合并前检查)。合并后主分支会再次运行 CI。

后端从 `backend/` 执行 `npm run build` 和 `npm run start`，独立提供 API 和图片。管理端按需单独部署，详见[Web 开发说明](web/README.md)。

## 配置

| 文件 | 说明 |
| --- | --- |
| `backend/.env` | 端口、漫画目录、SQLite 文件路径、只读开关和可选维护令牌（本地环境变量，不提交） |
| `app/lib/config.dart` | 后端 API 地址、更新清单地址 |

原图默认一次传输 1 张。可在 `backend/.env` 设置 `IMAGE_MAX_CONCURRENT_READS=2` 后重启服务，显式配置须为正安全整数。详见[参数校验](docs/commands.md#参数校验与错误输入)和[原图传输限制](specs/image-loading.convention.md#后端原图传输)。

## 发版（检查更新）

三端共用根目录 `version.json`。低于最低支持版本时必须更新，其他更新可推迟。发布前先核对[版本与兼容要求](specs/versioning.convention.md)，Android 需要[固定签名](docs/android-signing.md)。

每次改动都要[分别评估系统版本和最低支持版本](specs/versioning.convention.md#每次改动的版本评估)。业务请求携带 `X-Comic-Version`（调用方版本）和 `X-Comic-Minimum-Version`（调用方要求的最低后端版本）。出现 HTTP 412 时，通过 `GET /api/health` 确认需要升级哪一端。健康、就绪和直接图片请求不要求版本头。

需要发布时在同一个 PR [准备版本](docs/commands.md#powershell-手动发版)。用户合并后，主分支四项检查通过即自动打标签并发布，资产核验后才公布更新清单。部署与数据库迁移另行安排。
