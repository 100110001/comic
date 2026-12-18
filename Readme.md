# Comic

Flutter 阅读器支持 Windows、Android 和浏览器。Node.js 后端提供漫画和图片服务，React 管理端可按需独立运行。

[快速开始](#快速开始) · [书库初始化与同步](#书库初始化与同步) · [项目命令](docs/commands.md) · [文档与设计规范](docs/README.md) · [更新记录](CHANGELOG.md)

## 功能特性

- **书库浏览与搜索**：首页统一漫画网格，支持随机推荐、最近入库、最近更新、关键字搜索、精确作者作品和组合筛选。
- **连续阅读**：从首页选书后，阅读器按该列表顺序切换上一本／下一本，读完自动接续，整库末尾停止。
- **阅读器**：桌面滚轮/键盘翻页、沉浸式工具栏、图片失败重试、阅读进度记录、自动续章。
- **我的**支持最近阅读、收藏、收藏作者和新章提醒。详情页可管理阅读状态、完成记录、本机收藏夹和标签，核对设备进度冲突。
- **阅读设置**可保存本书偏好和书签。连续阅读支持图内定位。原生端可下载当前章节，从首页顶栏离线阅读。
- **书库维护**可运行只读健康检查。已手动改名且尚未同步的单本漫画可用[迁移命令](docs/commands.md#健康检查与单本改名)保留原 ID。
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
| `web/` | React + shadcn/ui 后台管理端（总览、请求缓存、API 调试、书库维护） |
| `scripts/` | 发版脚本（`release.ps1`） |
| `specs/` | 设计规范（spec 是设计的事实源） |
| `releases/` | 应用更新清单 |
| [docs/](docs/README.md) | 命令、接口、运维与排错指南 |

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

已有数据库升级时先备份并停用旧后端，在 `backend/` 核对配置后执行 `npm run db:init`，为阅读进度增加可空的原图 ID，再启动新后端并更新管理端与客户端。功能入口及验证范围见[五阶段路线图](docs/Comic发展路线图.md)。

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

原图默认一次传输 1 张。可在 `backend/.env` 设置 `IMAGE_MAX_CONCURRENT_READS=2` 后重启服务，显式配置须为正安全整数。详见[参数校验](docs/commands.md#参数校验与错误输入)和[原图传输限制](specs/image-loading.convention.md#后端原图传输)。

## 发版（检查更新）

三端共用根目录 `version.json`。低于最低支持版本时必须更新，其他更新可推迟。发布前先核对[版本与兼容要求](specs/versioning.convention.md)，Android 需要[固定签名](docs/android-signing.md)。

从[版本检查](docs/commands.md#改完代码后检查版本)开始，按[发版命令](docs/commands.md#powershell-手动发版)准备 PR。用户合并并授权发布后再推送标签。安装包上传并核验后才公布更新清单。
