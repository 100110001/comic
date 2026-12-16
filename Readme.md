# Comic

Flutter 阅读器支持 Windows、Android 和浏览器。Node.js 后端提供漫画和图片服务，React 管理端可按需独立运行。

[快速开始](#快速开始) · [书库初始化与同步](#书库初始化与同步) · [项目命令](docs/commands.md) · [文档与设计规范](docs/README.md) · [更新记录](CHANGELOG.md)

## 功能特性

- **书库浏览与搜索**：首页统一漫画网格，支持随机推荐、最近入库排序、关键字搜索（标题/作者）与收藏角标。
- **连续阅读**：从首页选书后，阅读器按该列表顺序切换上一本／下一本，读完自动接续，整库末尾停止。
- **可选超分**：后端 waifu2x 2×，原图先显示、后台增强、失败回退与缓存清理。
- **阅读器**：桌面滚轮/键盘翻页、沉浸式工具栏、图片失败重试、阅读进度记录、自动续章。
- **我的**：最近阅读、收藏、收藏作者。
- **设置**：浅色/深色/跟随系统主题、关闭窗口最小化到托盘（Windows）、检查更新（App 内更新）。

## 技术栈

- Flutter（Riverpod 状态管理）
- Node.js + Express + MySQL + Redis
- React + TypeScript + React Router + Vite + shadcn/ui（后台管理）
- Inno Setup（Windows 安装包）

## 项目结构

| 目录/文件 | 说明 |
| --- | --- |
| `app/` | 完整 Flutter 应用（源码、测试、平台工程和 Windows 安装器） |
| `backend/` | Node.js 后端 |
| `web/` | React + shadcn/ui 后台管理端（总览、请求缓存、超分监视、API 调试、书库维护） |
| `scripts/` | 发版脚本（`release.ps1`） |
| `specs/` | 设计规范（spec 是设计的事实源） |
| `releases/` | 应用更新清单 |
| [docs/](docs/README.md) | 命令、接口、运维指南与调查记录 |

## 快速开始

以下步骤面向本地开发。每个工程从仓库根目录新开一个终端，先启动后端，再按需启动阅读器或管理端。
工具版本与 CI 对齐，使用 Flutter 3.38.9、Node.js 24.11.1 和 pnpm 10.24.0。

### 1. 启动后端

换盘、换电脑或切换挂载目录时，先看[书库路径迁移](docs/书库路径迁移.md)。可用固定的 `COMIC_LIBRARY_ID` 让图片记录脱离盘符，旧绝对路径可通过 `COMIC_LEGACY_ROOT` 显式映射。

先在 `backend/.env` 核对 MySQL 连接、目标库 `DB_NAME` 和漫画目录。首次建库或升级旧库时，
安装依赖后先看下方的[书库初始化与同步](#书库初始化与同步)，完成初始化再启动服务。

```bash
cd backend
pnpm install --frozen-lockfile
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
可用 `ADMIN_PROXY_TARGET` 调整。维护接口默认关闭，启用后同步与章节排序修复需要确认，
目录整理仅提供预览。详见[后台维护使用说明](docs/后台维护使用说明.md)。

## 书库初始化与同步

以下命令均在 `backend/` 下按需执行。同步会写入数据库，执行前请确认漫画库已完整挂载。

| 场景 | 命令 |
| --- | --- |
| 首次建库、初始化表结构并同步 | `npm run setup` |
| 同步前只读检查可能被标记为缺失的漫画 | `npm run comics:preview-missing` |
| 已有数据库，日常扫描与增量导入 | `npm run comics:sync` |
| 仅预览目录整理，不移动文件 | `npm run comics:organize -- --dry-run` |

`setup` 是可重复执行的增量导入：已有漫画、章节和图片会复用原有 ID，收藏与
阅读进度不会因正常重新扫描而丢失，不需要也不应在重新导入前清空核心表。导入
成功后会自动失效本项目的 Redis 图片列表缓存；Redis 不可用时会提示并跳过缓存
清理，不影响数据库导入结果。

完整同步成功后，当前漫画库中缺失的漫画会被软删除并从列表、搜索、收藏和最近
阅读中隐藏，收藏及进度仍保留；原漫画按相同标题和作者放回后再次同步即可恢复。
改名或合并目录形成的新漫画不会自动继承旧条目的收藏及进度。此规则只处理漫画
级缺失，不清理仍存在漫画内部的旧章节、旧图片索引。

升级到支持软删除的版本后，先在 `backend/` 执行一次 `npm run setup`，自动为旧库
补充字段并同步，再重启后端；之后日常仍使用 `npm run comics:sync`。漫画库不可读、
扫描或导入失败时不标记缺失；扫描结果为空也会报错停止，需先确认挂载与目录结构。
首次离线时客户端无法获知新的删除状态，联网刷新后生效。

同步前建议先预览缺失项。待新增软删除的漫画超过 10 本或超过导入前可见数量的 20% 时，同步会停止。请先核对目录和挂载状态，详见[缺失预览与同步](docs/commands.md#缺失预览与同步)。

需要单独清理本项目缓存时运行：

```bash
npm run cache:clear
```

手动命令在 Redis 不可用时返回失败，方便脚本和运维发现缓存并未清理。

## 检查与部署

| 执行目录 | 本地检查（依次执行） |
| --- | --- |
| `app/` | `dart format --output=none --set-exit-if-changed lib/ test/`、`flutter analyze`、`flutter test` |
| `backend/` | `npm run lint`、`npm run test` |
| `web/` | `pnpm run lint`、`pnpm run build` |

后端测试会先构建，再使用临时文件运行，不扫描真实漫画库。依赖升级、自动修复、
客户端打包与发版步骤见[项目命令速查](docs/commands.md)。

后端从 `backend/` 执行 `npm run build` 和 `npm run start`，独立提供 API 和图片。管理端按需单独部署，详见[Web 开发说明](web/README.md)。

## 配置

| 文件 | 说明 |
| --- | --- |
| `backend/.env` | 端口、数据库连接、漫画目录（本地环境变量，不提交） |
| `app/lib/config.dart` | 后端 API 地址、更新清单地址 |

机械硬盘场景下，后端原图 `/static` 默认一次传输 1 张，其余按到达顺序排队，减少多张图片同时读盘。可在 `backend/.env` 设置 `IMAGE_MAX_CONCURRENT_READS=2` 增加到两张；未设置或不是正整数时使用 1，修改后重启后端生效。

额度由同一后端进程的客户端共享，只约束原图 HTTP 传输；列表、搜索和章节元数据接口不占额度，扫描与超分任务的磁盘访问也不由此队列控制。慢客户端会延长后续图片等待；最多等待 256 个请求，排队超过 60 秒或队列满时返回可重试的 503，单次传输超过 120 秒断开。客户端断开后立即移除排队或释放额度，多进程部署的额度不会自动合并。

## 发版（检查更新）

Android 发布前配置[固定签名](docs/android-signing.md)，后续版本始终复用同一份密钥。

版本分级、开发兼容性记录与发版要求统一见[版本与更新规范](specs/versioning.convention.md)。
Windows/Android 正式构建启动自动检查，设置页也可手动检查。
三端由根目录 `version.json` 统一维护，业务请求会检查双方版本。当前版本低于统一最低支持版本时必须更新；其余新版本可以稍后更新。
Windows 静默安装、Android 唤起系统安装器；取消安装不会解除强更。

更新源为 `https://github.com/100110001/comic/releases/latest/download/update.json`，
只有安装包上传并核验后才公布。已确认的更新要求会本地保存，断网不会解除；首次检查失败允许进入。
从未安装过此机制的历史客户端仍只能手动检查。

在 Claude Code 中使用 `/release X.Y.Z 更新说明` 准备发版 PR；自行合并到 `master`
后，使用 `/release publish X.Y.Z` 推送标签，触发 CI 自动构建并上传安装包。

标签构建失败时，先将流程修复合并到 `master`，再运行
`gh workflow run release.yml --ref master -f tag=vX.Y.Z` 重试现有标签。
流程使用主分支发布工具构建原标签源码，保持标签不动；已正式发布的版本禁止覆盖。
完整用法和 PowerShell 手动流程见 [项目命令速查](docs/commands.md)。

`scripts/release.ps1` 要求变更级别、兼容性说明和更新说明，统一同步版本及递增构建号。
提高最低版本必须给出原因，默认继承旧门槛。CI 通过草稿发布上传五个资产，核验后才正式发布。

## 本地漫画超分（可选）

仓库已包含 Windows 便携引擎 `20250915`、`models-cunet` 模型和许可证，位于 `backend/tools/waifu2x/`，正常拉取项目后即可配置启用，无需额外下载。Flutter 客户端无需安装引擎。需要兼容 Vulkan 的显卡与驱动。`backend/` 下的 `npm run setup:waifu2x` 保留为重新下载与更新入口；脚本校验官方包的 SHA256，更新版本时须同步修改脚本内的版本与校验值，并提交更新后的引擎、模型文件。

后端默认允许超分，无需设置 `WAIFU2X_ENABLED=1`；如需禁用，在 `backend/.env` 设置 `WAIFU2X_ENABLED=0` 并重启后端。在设置页“阅读”中开启“默认开启 2× 超分”，新进入的漫画阅读器会自动使用超分，并提前处理当前页及后两页，翻页时推进预处理窗口；阅读器工具栏可临时关闭，不修改设置默认值。未保存偏好时默认关闭。原图先显示，就绪后显示增强图。失败仍可阅读原图，可通过“重试超分”重提。关闭入口立即回原图。

| 环境变量 | 默认值 / 用途 |
| --- | --- |
| `WAIFU2X_ENABLED` | `1`，设为 `0` 禁用 |
| `WAIFU2X_EXECUTABLE` | `tools/waifu2x/waifu2x-ncnn-vulkan.exe`，Linux 使用无后缀文件 |
| `WAIFU2X_MODEL_DIR` | 引擎目录内 `models-cunet` |
| `WAIFU2X_CACHE_DIR` | `data/super-resolution`，必须在 `COMIC_ROOT` 外 |
| `WAIFU2X_CACHE_MB` | `2048`，按最近访问清理磁盘缓存 |
| `WAIFU2X_TIMEOUT_MS` | `60000`，单图推理超时 |

启动管理端后访问 `/super-resolution-monitor`（本机默认 `http://127.0.0.1:5173/super-resolution-monitor`），可观察每次超分提交、缓存命中、排队/处理/失败，并拖动对比原图与增强图。记录最近 500 次提交，后端重启清空；监视页只观察，不主动生成超分。

Linux/macOS 可手动部署对应官方便携包并配置路径；一份缓存目录只交给一个后端进程。更新引擎或模型后需要重启后端。任务队列不持久化，重启后可重新提交，已有缓存仍可复用。

第一版固定 2×、关闭降噪；超过 2000 万输入像素的图片回退原图。生成结果与漫画目录分开，原文件不修改；阅读器菜单可清空超分缓存并回原图。PNG/JPEG 的普通网络加载与 Flutter 尺寸解码策略继续沿用现有实现。超分输出采用无损 WebP；结果体积可能显著大于原始 JPEG，请按磁盘容量配置缓存。
