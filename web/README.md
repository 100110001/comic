# 后台 Web 工程

React + TypeScript + React Router + Vite + Tailwind CSS + shadcn/ui 的独立管理端。Flutter 保留在 `app/`，业务 API 在 `backend/`。

## 页面与结构

- `/`：运行总览。
- `/requests`：请求、缓存、趋势、接口耗时和数据库观测。
- `/api-debug`：接口目录、请求编辑、写操作确认与响应查看。
- `/library` 提供漫画表格、网格、搜索排序及单本详情。
- `/import` 使用浏览器目录选择器。宽屏左列选漫画，中列核对章节，右列管理任务队列与章节备份。任务详情抽屉提供续传、排序和来源清理。旧的 `/tasks`、`/backups` 及对应的 `.html` 地址会跳转到本页相应区域。
- `/maintenance` 提供健康检查、缺失预览、全库同步、整理预览与排序修复。配置见[后台维护使用说明](../docs/后台维护使用说明.md)。

`src/routes.tsx` 维护路由及导航元信息；`components/layout.tsx` 提供公共布局。页面放在 `pages/`，快照类型、接口目录及轮询生命周期放在 `lib/`，通用展示放在 `components/`，官方 shadcn 组件源码放在 `components/ui/`。

内部导航使用 React Router 的 Link/NavLink，Web 端旧的 `.html` 地址自动跳到无后缀路径，保留查询参数和片段，支持前进后退和直接刷新。切换页面或定位查询会重建页面状态。导入连接与上传由公共布局管理，站内切换仍可继续上传。未知页面显示不存在；生产后端没有通用 SPA 回退。

## 开发与检查

生产站点须一起部署构建生成的 `version.json`。版本由仓库发版脚本统一同步。最低支持版本和刷新规则见[三端启动检查](../specs/versioning.convention.md#三端启动检查)。

在本目录执行（pnpm 10.24.0，CI Node.js 24.24.0）：

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm run fix
pnpm run lint
node --test tests/version.test.mjs
pnpm run build
pnpm preview
```

- `lint`：Oxfmt 只读格式检查 → Oxlint（含 TypeScript、React Hooks、可访问性规则，警告使检查失败）→ `tsc --noEmit`。
- `fix`：Oxlint 可自动修复项 → Oxfmt 格式化；修复后仍运行 lint。
- `build`：类型检查后输出 `dist/`，不发布源码映射；构建产物不提交。
- 推送到 `main` 或创建、更新 PR 时，`web-check` 始终执行冻结安装、lint、版本测试和构建，并核对入口引用的脚本与样式。Flutter、后端和原型按[项目改动范围](../specs/project-layout.convention.md#主分支保护与-ci)执行检查。

开发绑定 `127.0.0.1:5173`，预览绑定 `127.0.0.1:4173`；端口占用时失败，不自动换端口或结束占用者。开发代理仅转发 `/api` 和 `/static`，默认后端 `http://127.0.0.1:8888`。不同端口可在忽略提交的 `.env.local` 配置：

```dotenv
ADMIN_PROXY_TARGET=http://127.0.0.1:8888
```

该变量只用于 Vite 服务端代理，不以 `VITE_` 前缀注入浏览器。不要把数据库路径或维护凭据放进前端。preview 只预览构建资源，没有业务代理，完整验收使用开发代理或独立部署的 Web 服务。

## 组件与浏览器样式

使用本地 shadcn/ui 组件与 `cn`。管理端默认深色，导航底部可选跟随系统、浅色或深色。Tailwind Preflight 统一默认边距和表单基础样式；正文16px，说明、控件和表格至少14px，内置 Noto Sans SC，无外部 CDN。

Button、Card、Badge、Table、Tabs、Select、Dialog、Input、Textarea、Label、Checkbox、Slider 源码保留在项目内。按需由官方 CLI 引入后审查生成结果：确保 `cn` 导入 `@/lib/utils`，不要保留额外同名包；检查中文可访问性名称，随后运行 fix/lint/build。业务组件不直接修改 DOM 或将动态内容当 HTML 插入。

## 构建与部署

本地使用只需启动后端，再从 `web/` 执行 `pnpm dev`。后端端口不再提供页面，旧书签需切换到管理端端口。

生产环境按需在 `web/` 运行 `pnpm run build`，由独立静态服务托管 `dist/`，站点根目录只公开构建产物。

- 将 `/api`、`/static` 及其子路径原样代理至后端，保留 Host 和协议以满足维护接口同源校验。按完整路径段匹配，避免拦截 `/api-debug`。
- 代理需接受最大 16 MiB 的清单和 64 MiB 的单张图片。目录选择使用本机回环地址或 HTTPS，远程工作台需维护凭据。
- 首页、上述子页面和相应的 `.html` 旧路径返回 `index.html`，入口禁用缓存。带哈希的 `/assets/` 资源可长期缓存。缺失资源和未匹配的接口不回退到首页。
- 反向代理须保留业务请求的 `X-Comic-Version` 和 `X-Comic-Minimum-Version`。最低版本非零时，缺少两个版本头的业务请求会收到 HTTP 412。

## 验证边界

使用临时快照、图片和模拟接口验收，避免连接业务库或漫画目录。

- 在桌面和窄屏上直接打开并刷新各页面，检查旧链接、导航、折叠面板和横向溢出。
- 模拟首次加载失败和轮询中断，检查错误提示、旧数据保留与恢复刷新。
- API 调试发送非 GET 请求前须确认。取消等待无法保证服务端撤销操作。
- 书库维护按[使用说明](../docs/后台维护使用说明.md)检查预览、确认和取消流程。页面行为见[管理端页面规范](../specs/backend-pages.spec.md)。

## 分批升级

先通过 `/api/health` 核对[双向兼容条件](../specs/versioning.convention.md#双向兼容检查)。从 1.x 升级时，可先将三端过渡到已支持版本声明且仍兼容旧端的 2.x（例如 2.4.0），再部署要求至少 2.0.0 的版本。先提供客户端安装包，更新管理端并刷新已打开的页面，最后切换后端。管理端收到 HTTP 412 后复查版本，不自动重发写入请求。
