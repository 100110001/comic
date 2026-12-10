---
title: feat: 完整迁移后台管理界面
type: feat
date: 2026-12-10
origin: specs/changes/2026-12-10-admin-web-migration/define.md
---

# feat: 完整迁移后台管理界面

## 摘要与需求

旧后台已有完整行为，独立 Web 目前只有基础页。依照定义中的 R1—R6 迁移四页并切换服务入口。

## 技术决策

- 使用现有 React、Vite 和 shadcn/ui，按页面分模块，使用明确快照类型和共享轮询 hook，不引入状态库。
- 轮询的超时覆盖正文读取；互斥、卸载取消、失败保留旧值。趋势使用快照时间，保留服务端汇总与 P95。
- 图片预览按记录及地址身份隔离加载状态，以原图自然尺寸统一两图坐标。
- 页面服务只注册四个历史入口；静态挂载只暴露构建 assets，不挂仓库或源码目录。
- 旧资源在隔离验收通过后删除。使用官方 CLI 生成 Table、Tabs、Select、Dialog 等组件。

## 实现单元

### U1. 已完成：公共布局、总览与请求缓存（本地提交）

- 依赖：现有基础工程。
- 文件：web/src、web/vite.config.ts、web/package.json、web/pnpm-lock.yaml。
- 对应 R1、R5；共用布局、格式化、轮询、表格和筛选组件，保留统计语义及旧快照兼容。
- 验证：首次失败不显示零、恢复立即刷新、分类只影响路由汇总而明细筛选独立、SQL 观测兼容；运行全套门禁。

### U2. 已完成：超分监视与 API 调试（本地提交）

- 依赖：U1。
- 文件：web/src/pages、web/src/lib、web/src/components。
- 对应 R2、R3、R5；2秒只读监视、稳定选择与安全预览；调试目录复用旧示例数据，非GET通过 Dialog 冻结待确认配置。
- 验证：查询定位、淘汰清预览、增强图真实加载、缩放分栏、确认取消/Escape、30秒含正文超时、错误状态与字节数；运行全套门禁。

### U3. 已完成：后端接入、隔离验收和旧资源清理（本地提交）

- 依赖：U1、U2。
- 文件：backend/src/controllers/pages.ts、backend/src/routes/pages.ts、backend/src/app.ts、backend/package.json、backend/public、web/README.md、Readme.md、docs/后台Web迁移路线.md、.github/workflows/ci.yml。
- 对应 R4、R6；后端提供 web/dist 的明确入口及 assets，提供联合构建命令与部署说明，CI 构建产物验收不改变现有范围实验。
- 验证：临时 Express 静态服务和替身快照，四入口/查询/刷新、资源404与源码不可访问；浏览器桌面和窄屏；现有测试及全部七项门禁。

## 范围与版本

不新增测试文件，不触碰业务数据、GPU、无关未跟踪文件或 CI 范围实验。客户端无需发版，级别无；旧客户端兼容，最低支持版本不变。部署时先构建 Web，再将 web/dist 与后端一起交付，无数据库迁移。

## Spec Impact

- 更新 specs/web-frontend.spec.md：四页、轮询与组件边界、开发代理、部署资产。
- 更新 specs/backend-pages.spec.md：React 构建与白名单页面服务，保持业务交互合同。
- 更新 specs/project-layout.convention.md：Web 业务工程和联合构建职责。
- 核对 specs/backend-observability.spec.md、specs/super-resolution.spec.md：统计和只读监视契约不变，仅更新页面技术描述。

## 风险与依据

依据 backend/public/dashboard.js、api-debug.js、super-resolution-monitor.html；现有后端测试没有页面断言，使用临时隔离服务补充。未验证生产数据/GPU效果不得标记为实测。
