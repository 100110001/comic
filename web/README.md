# 后台 Web 工程

React + TypeScript + React Router + Vite + Tailwind CSS + shadcn/ui 的独立管理端。Flutter 保留在 `app/`，业务 API 在 `backend/`。

## 页面与结构

- `/`：运行总览。
- `/requests.html`：请求、缓存、趋势、接口耗时和数据库观测。
- `/super-resolution-monitor.html`：只读超分监视、筛选与图片对比。
- `/api-debug.html`：接口目录、请求编辑、写操作确认与响应查看。
- `/maintenance.html`：需维护凭据的缺失/整理预览与任务结果；同步与排序修复需明确确认，文件移动仍未开放。配置见[后台维护使用说明](../docs/后台维护使用说明.md)。

`src/routes.tsx` 维护路由及导航元信息；`components/layout.tsx` 提供公共布局。页面放在 `pages/`，快照类型、接口目录及轮询生命周期放在 `lib/`，通用展示与图片预览放在 `components/`，官方 shadcn 组件源码放在 `components/ui/`。

内部导航使用 React Router 的 Link/NavLink，保留历史 URL、查询参数、前进后退和直接刷新。改变页面或定位查询会重建该页面状态，并取消旧页面的请求。未知页面显示不存在；生产后端没有通用 SPA 回退。

## 开发与检查

在本目录执行（pnpm 10.24.0，CI Node.js 24.11.1）：

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm run fix
pnpm run lint
pnpm run build
pnpm preview
```

- `lint`：Oxfmt 只读格式检查 → Oxlint（含 TypeScript、React Hooks、可访问性规则，警告使检查失败）→ `tsc --noEmit`。
- `fix`：Oxlint 可自动修复项 → Oxfmt 格式化；修复后仍运行 lint。
- `build`：类型检查后输出 `dist/`，不发布源码映射；构建产物不提交。
- CI 每次 push/PR 独立执行冻结安装、lint、build，并核对入口引用的脚本与样式存在；保留原有 Flutter/后端范围实验。

开发绑定 `127.0.0.1:5173`，预览绑定 `127.0.0.1:4173`；端口占用时失败，不自动换端口或结束占用者。开发代理仅转发 `/api` 和 `/static`，默认后端 `http://127.0.0.1:8888`。不同端口可在忽略提交的 `.env.local` 配置：

```dotenv
ADMIN_PROXY_TARGET=http://127.0.0.1:8888
```

该变量只用于 Vite 服务端代理，不以 `VITE_` 前缀注入浏览器。不要把数据库、Redis 或其他凭据放进前端。preview 只预览构建资源，没有业务代理，完整验收使用后端同源入口或隔离替身服务。

## 组件与浏览器样式

使用官方 shadcn/ui 的默认中性深色主题，沿用本地 `cn`。Tailwind Preflight 统一默认边距和表单基础样式；正文16px，说明、控件和表格至少14px，系统字体，无外部 CDN。

Button、Card、Badge、Table、Tabs、Select、Dialog、Input、Textarea、Label、Checkbox、Slider 源码保留在项目内。按需由官方 CLI 引入后审查生成结果：确保 `cn` 导入 `@/lib/utils`，不要保留额外同名包；检查中文可访问性名称，随后运行 fix/lint/build。业务组件不直接修改 DOM 或将动态内容当 HTML 插入。

## 构建与部署

分别在 Web 和后端冻结安装依赖，然后从 `backend/` 运行：

```powershell
npm run build:admin
npm run start
```

`build:admin` 先构建 Web，再编译后端。后端原 `build` 与 `test` 仍仅处理后端，不隐式依赖 Web 安装。

部署保留目录关系：`backend/dist/` 与 `web/dist/` 同属仓库布局；同时交付后端运行依赖、运行配置和 Web 产物。后端按模块位置定位 Web，不依赖当前启动目录。已注册的管理页面入口返回 `web/dist/index.html` 并禁止缓存；只有 `/assets` 挂载构建资源（内容哈希文件长期缓存）。`/api`、`/static`、超分文件、未知路径及不存在的 assets 不回退为页面，不公开源码、配置或仓库根目录。构建入口缺失时页面返回中文503，API仍可独立工作。

本次不需要客户端发版，版本级别无；旧客户端兼容，最低支持版本不变，无数据库迁移。先完成 Web 构建，再将产物与后端一起部署；不要仅替换后端而漏掉管理端产物。

## 验证边界

监视页只读；API 调试非 GET 显式确认，取消等待不保证服务端已接受的操作被撤销。隔离验收使用临时快照和图片，不连接业务库、Redis、漫画目录或 GPU。完整记录见 [后台 Web 迁移路线](../docs/后台Web迁移路线.md)。
