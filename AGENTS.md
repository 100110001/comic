## 规范与变更循环

- 规范文件（`*.spec.md`、`*.convention.md`）是本仓库设计的事实源。开始处理某个
  区域前先搜索相关规范；代码应以规范为准，而不是反过来。
- 完整规范格式及 **定义 → 计划 → 实现 → 收割** 变更循环位于
  `.claude/spec-conventions.md`。该文件同步自 `brindlechute/playbook`，不要原地
  修改。
- 使用 `.claude/skills/` 下的 `br-define`、`br-plan`、`br-work`、`br-reaper`
  运行变更循环。这些技能同样由上游同步，不要原地修改。

## 项目边界

- `app/` 是完整 Flutter 项目。Flutter、Dart、Android、iOS、Web、Windows 和
  Inno Setup 相关命令均从该目录执行。
- `backend/` 是独立 Node.js 后端项目，其命令从该目录执行。
- `web/` 是独立 React + TypeScript + React Router + Vite + shadcn/ui 管理前端工程，命令从该目录执行；管理端独立运行，开发通过 Vite 代理 API 和图片，Web 端兼容历史 URL，维护预览见 maintenance-tasks.spec.md。
- 仓库根目录用于共享规范、CI、文档和发版协调；根级 `scripts/release.ps1`
  负责跨应用目录与仓库级发布元数据的发版流程。

## 构建与 CI 门禁

在认为一个 `br-work` 单元完成前，从 `app/` 运行：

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
`web/pnpm-lock.yaml` 锁定，CI 独立 `web-check` 每次 push/PR 均执行冻结安装、检查和构建。
Web 的 lint 使用 Oxfmt、Oxlint 和 TypeScript；fix 自动修复后仍须运行 lint/build。
管理端使用 shadcn/ui 默认中性色与本地组件，统一浏览器控件样式；正文16px，说明和表格至少14px。

GitHub Actions 位于 `.github/workflows/`：push/PR 使用固定的 Flutter **3.38.9**
运行格式检查、`flutter analyze`（包含 `flutter_lints`）与 `flutter test`；后端
独立使用 Node.js **24.11.1**、pnpm **10.24.0** 分别运行 `lint` 与 `test`。
lint 只执行格式、ESLint 和 TypeScript 类型检查，不生成构建产物、不运行测试。
test 先构建生成 `dist/`，再运行测试；测试可启动本机临时 HTTP 服务、使用临时目录
中的测试文件，不扫描真实漫画库或连接业务数据库。`npm run fix` 用于自动修复 lint
后格式化；修复后仍需运行 `lint` 与 `test`。推送 `v*` 标签后自动构建 Windows 和 Android，并上传
GitHub Release。依赖分别由已提交的 `app/pubspec.lock` 与
`backend/pnpm-lock.yaml` 锁定。

CI 在工作流内部判断改动范围：`app/` 改动执行 Flutter 门禁，`backend/` 改动执行
后端门禁；仅明确的仓库 Markdown 文档改动免检，CI、共享配置和未知文件改动检查
两边。文档白名单、差异范围与失败处理以 `specs/project-layout.convention.md` 为准。
所有范围仍生成 `check` 状态；本地 `br-work` 完成门禁仍须执行以上七项命令。

## 提交约定

提交消息不要求附加 trailer。

## 版本与更新

- 每次改完代码、提交之前，从根目录执行 `./scripts/check-version.ps1`。根据实际行为判断本次是否需要统一发版，并在交付时说明依据、建议级别和最低版本是否需要调整。可用 `-Impact none|patch|minor|major` 核算候选版本。未要求发版时仅提示，不改版本、打标签或发布。
- 涉及应用或后端行为的变更须阅读 `specs/versioning.convention.md`，在 PR 中记录
  客户端是否需要发版、版本级别、旧客户端兼容性、最低支持版本调整及部署顺序。
- 强制更新由当前版本与对应平台的最低支持版本比较决定；不能仅凭主版本变化判断。
- 发版按同一规范汇总变更。安装包就绪后才公布新更新清单，不自动提高最低版本。

## 文档语言

- 本项目的人类可读文档只使用中文，包括 README、spec、convention，以及
  `define.md`、`plan.md`、`learnings.md` 等变更过程文档。
- 不为同一内容维护额外的英文版本。代码标识、文件路径、命令和外部专有名词
  保持原样，不强行翻译。
- `.claude/` 下明确标注为上游同步的文件不受中文化要求约束，也不得为此原地修改。

## 变更工作流（用户偏好）

- 本次仅允许将 PR #91 合并后的这次协作规范文档更新直接提交并推送到 `master`。该提交推送后例外立即失效，不适用于后续任务。
- 此后所有更新（包括代码、文档、配置、CI、发版及紧急修复）均从最新 `origin/master` 创建独立的 `codex/<任务名>` 分支。保留其他任务的修改，不复用已合并分支，不直接提交或推送到 `master`。
- 每完成一个已验证的小步骤就提交到任务分支。推送任务分支，创建以 `master` 为目标的 PR，说明变更及验证结果。
- 所有更新均通过 PR 合并。由用户审核并合并，未经明确授权不自行合并、部署或发布。合并后同步本地 `master`，下个任务另建分支。
