## 规范与开发流程

- 规范文件（`*.spec.md`、`*.convention.md`）是本仓库设计的事实源。开始处理某个
  区域前先搜索相关规范；代码应以规范为准，而不是反过来。
- 规范格式及变更流程见[开发与规范维护](specs/development.convention.md)。明确需求、
  按需规划、分步实施，在任务 PR 中核对正式规范和验证结果。
- Windows 和 Android 客户端的界面与交互变更默认遵循[设计先行流程](specs/development.convention.md#flutter-客户端设计先行)。
  先改 `design/` 并分别预览两端，用户确认方案后再同步正式规范、实现 `app/` 并按平台验收。
  只要求原型时止于 `design/` 和相关说明。无界面或交互变化的任务可直接实施。
- 开发与交付按 [comic-workflow](.agents/skills/comic-workflow/SKILL.md) 执行，
  版本评估、准备与发布核对按 [comic-release](.agents/skills/comic-release/SKILL.md) 执行。
  未自动发现技能时直接读取链接中的说明。
- Compound Engineering 可选，仅辅助讨论、规划、诊断和评审。不要调用插件自动实施、
  提交、推送、处理 PR 或发版。提交、推送与创建 PR 统一执行下文的项目流程。

## 项目边界

- `app/` 是完整 Flutter 项目。Flutter、Dart、Android、iOS、Web、Windows 和
  Inno Setup 相关命令均从该目录执行。
- `design/` 是 Windows 和 Android 共用的 [React 交互原型](design/README.md)，使用本地示例数据。
  修改原型后从该目录运行 `pnpm run lint` 和 `pnpm run build`，并按[交互对照清单](design/交互对照.md)验证受影响场景。
- `backend/` 是独立 Node.js 后端项目，其命令从该目录执行。
- `web/` 是独立 React + TypeScript + React Router + Vite + shadcn/ui 管理前端工程，命令从该目录执行；管理端独立运行，开发通过 Vite 代理 API 和图片，Web 端兼容历史 URL，维护预览见 maintenance-tasks.spec.md。
- 仓库根目录用于共享规范、CI、文档和发版协调；根级 `scripts/release.ps1`
  负责跨应用目录与仓库级发布元数据的发版流程。

## 构建与 CI 门禁

每个实施单元完成前，从 `app/` 运行以下命令。

```bash
dart format --output=none --set-exit-if-changed lib/ test/
flutter analyze
flutter test
```

并从 `backend/` 运行：

```bash
npm run lint
npm run test
```

并从 `web/` 运行 `pnpm run lint` 与 `pnpm run build`。Web 依赖由
`web/pnpm-lock.yaml` 锁定，`web-check` 在 PR 和 `main` 推送触发的 CI 中均执行冻结安装、检查和构建。
Web 的 lint 使用 Oxfmt、Oxlint 和 TypeScript；fix 自动修复后仍须运行 lint/build。
管理端使用 shadcn/ui 默认中性色与本地组件，统一浏览器控件样式；正文16px，说明和表格至少14px。

GitHub Actions 位于 `.github/workflows/`：push/PR 使用固定的 Flutter **3.50.4**
运行格式检查、`flutter analyze`（包含 `flutter_lints`）与 `flutter test`；后端
独立使用 Node.js **24.24.0**、pnpm **10.24.0** 分别运行 `lint` 与 `test`。
lint 执行 Oxfmt 格式检查、Oxlint、TypeScript 类型和 API 契约生成文件检查，不生成构建产物、不运行测试。
test 先构建生成 `dist/`，再运行测试；测试可启动本机临时 HTTP 服务、使用临时目录
中的测试文件，不扫描真实漫画库或连接业务数据库。`npm run fix` 用于自动修复 lint
后格式化；修复后仍需运行 `lint` 与 `test`。升版 PR 合并后由 CI 完成标签与 GitHub Release。
依赖分别由已提交的 `app/pubspec.lock` 与
`backend/pnpm-lock.yaml` 锁定。

CI 在工作流内部判断改动范围，始终生成四个检查状态。仅改 `design/` 时跳过 Flutter 和后端门禁，
保留版本核对和管理端检查。`design-check` 在原型、共用字体和图标、根版本或 CI 等共享文件
变化时执行冻结安装、lint 和构建。具体范围见[主分支保护与 CI](specs/project-layout.convention.md#主分支保护与-ci)。
本地仍须执行以上七项命令。涉及原型及其共用资源时，另在 `design/` 执行 lint 和构建。

## 主分支保护

- `main` 只接受 PR，禁止直接推送、强推或删除。GitHub 规则集未配置绕过者。
- 合并前，任务分支必须包含最新 `main`，且 GitHub Actions 的 `check`、`backend-check`、
  `web-check`、`design-check` 全部通过。分支落后时同步主线，复核版本基线并等待新一轮检查。
- 交付时报告[合并前检查](docs/commands.md#合并前检查)结果，仍由用户审核合并。
  合并后主分支重新运行 CI，只有版本递增且四项检查成功才自动发布。

## 提交约定

提交消息不要求附加 trailer。

## 版本与更新

- 每次改动都要分别评估系统版本和最低支持版本，说明是否调整及依据。兼容时沿用门槛，
  提高前须取得用户对新门槛和原因的明确授权。每次提交前从根目录运行
  `./scripts/check-version.ps1`。每次创建或更新 PR 都按
  `specs/versioning.convention.md` 评估实际行为，核对最新 `origin/main` 和上一正式
  Release。一个 PR 只升一次版本，追加提交须复核影响及说明，合并前若基线变化须重新核算。
- 影响用户使用的变更默认三端统一发版。兼容修复、样式调整、性能优化用 `patch`，
  兼容新功能用 `minor`，公开协议不兼容用 `major`。纯文档、测试、CI 和开发工具默认不发布。
  用户可明确暂缓，下一次汇总全部未发布变更，取最高级别。可用 `-Impact` 核算候选版本。
- 在当前任务分支用 `scripts/release.ps1` 一并提交版本、清单和更新日志，更新同一个 PR。
  禁止提前打标签、另开升版 PR 或直接推送主分支。PR 中列出是否自动发布、当前及目标版本、
  分级依据、兼容性、最低版本、迁移与部署顺序。交付文件有变化却不升版时，在正文单独一行写
  `暂缓发版：具体原因` 或 `无需发版：具体原因`。
- 由用户审核合并。合并升版 PR 即授权 CI 在主分支四项检查通过后对该合并提交打标签并发布。
  普通 PR 不发布。资产核验后才公布更新清单，失败按[发布说明](docs/commands.md#powershell-手动发版)恢复，
  不移动标签或覆盖正式版。强制更新只由最低支持版本决定，提高门槛需用户明确授权并提供原因。

## 文档语言

- 本项目的人类可读文档只使用中文，包括 README、设计规范、项目技能、计划和经验记录。
- 不为同一内容维护额外的英文版本。代码标识、文件路径、命令和外部专有名词
  保持原样，不强行翻译。

## 变更工作流（用户偏好）

- **禁止直接向 `main` 提交或推送任何变更。**
- 每个任务都从最新 `origin/main` 创建独立的 `codex/<任务名>` 分支。保留其他任务的修改，不复用已合并分支。
- 每完成一个已验证的小步骤就提交到任务分支。推送任务分支，创建以 `main` 为目标的 PR，说明变更及验证结果。
- 所有更新均通过 PR 合并。由用户审核并合并，不自行合并。除上述自动发布外，手动发布、部署和数据库迁移均须用户另行授权。合并后同步本地 `main`，下个任务另建分支。
