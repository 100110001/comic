---
status: complete
scope: feature
---

# 独立后台 Web 基础工程

## 职责与边界

- `web/` 是独立的 React、TypeScript、Vite 工程，使用 Tailwind CSS 与 shadcn/ui 组件源码；依赖由本目录 pnpm 锁文件管理。
- 入口仅提供中文起始页及可展开、收起的迁移顺序。起始页明确标示尚未接入监控数据，不发送业务 API 请求，不要求数据库、Redis 或 GPU。
- Button、Card、Badge 源码位于 `src/components/ui/`，共用本地 `cn` 工具和 CSS 主题变量。字体、图标及运行资源不依赖外部 CDN。
- 展开按钮的 `aria-expanded` 与列表显示状态同步；窄屏内容自然换行，说明文字不小于 14px，正文为 16px。
- `app/` 仍是 Flutter 项目。现有四个后台页面继续由 `backend/public/` 提供，Web 构建产物未接入后端页面服务；旧页面契约见 `backend-pages.spec.md`。

## 开发与构建

- 命令从 `web/` 执行。开发服务绑定 127.0.0.1:5173，构建预览绑定 127.0.0.1:4173，端口占用时失败，不自动换端口或清理占用者。
- lint 检查格式、ESLint 和类型，build 先检查类型再输出 `dist/`。依赖目录、构建产物和本机配置不提交。
- 当前无后端代理或 API 环境变量；开发服务器与 preview 不作为生产部署服务。
- CI 的独立 `web-check` 在现有 push/PR 触发条件下执行冻结依赖安装、lint 和 build，不改变既有 app/backend 范围判断。
