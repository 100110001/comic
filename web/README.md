# 后台 Web 工程

React + TypeScript + Vite + Tailwind CSS + shadcn/ui 的独立管理端。目前只有可交互起始页，业务页面仍由 `backend/public/` 提供。Flutter 项目保留在 `app/`。

在本目录执行：

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm run lint
pnpm run build
pnpm preview
```

开发地址为 `http://127.0.0.1:5173`，构建预览使用 4173；端口被占用时失败退出，不自动换端口或结束其他进程。预览前先构建，输出为忽略提交的 `dist/`。开发与预览服务不是生产部署入口。

`lint` 检查格式、ESLint 与 TypeScript；`fix` 修复格式和可自动修复的问题，之后仍需执行 lint。依赖由独立 `pnpm-lock.yaml` 锁定，使用 pnpm 10.24.0。CI 使用 Node.js 24.11.1。

`src/components/ui/` 中的 Button、Card、Badge 由官方 `shadcn@4.24.1` CLI 引入，样式合并统一使用 `src/lib/utils.ts` 的 `cn`。组件源码留在项目内，主题变量在 `src/index.css`。按需添加组件，例如：

```powershell
pnpm dlx shadcn@4.24.1 add table tabs dialog
```

添加后审查生成代码及依赖变化，再运行检查。目前没有 API 请求、开发代理或后端凭据配置，启动页面不需要数据库、Redis 或 GPU。

分步计划见 [后台 Web 迁移路线](../docs/后台Web迁移路线.md)。
