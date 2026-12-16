# Flutter 客户端与后台管理端 UI 改版计划

**来源：** `specs/changes/2026-12-16-flutter-admin-ui-refresh/define.md`

## 方案

- 以仓库现有 shadcn 中性深色后台作为后台视觉基线；Flutter 浅色/深色向同一灰阶语义靠拢，后台保持深色形态。
- 两端分别维护 Flutter `ThemeExtension` 与 Web CSS 变量，不引入跨工程组件依赖或新的设计系统依赖。
- 统一常用间距档位 `4/8/12/16/24/32/48`、语义文字颜色、字体层级与圆角。保留封面 3:4、漫画元数据紧凑布局及阅读器独立画布。
- 手机触控范围、系统文字缩放、后台可读字号、键盘焦点及减少动画行为作为布局约束，不以视觉紧凑为由缩小。
- 逐个页面调整，使所有主要路由使用统一页头、区块、输入、筛选、状态与表格样式。保持现有数据和操作状态不变。

## 实施单元

### U1. ✅ 两端基础令牌与应用外壳（PR #98）

- Flutter：`app/lib/theme.dart` 的浅/深中性色、语义状态色、字号/字重主题、间距档位和组件主题；`app/lib/main.dart` 桌面导航和全局应用外壳；通用页头、状态展示组件。
- 后台：`web/src/index.css` 的中性变量、排版与间距基础；`web/src/components/layout.tsx` 的导航和页面头部。
- Flutter 收藏状态继续使用粉红色；Web 图表保留分类色，状态文字同时可读。

### U2. ✅ Flutter 页面与共用内容组件（PR #98）

- 调整首页/搜索、我的书库、详情、设置及阅读器菜单、目录和控制层的视觉层级、留白、字体和控件样式。
- 对齐 `app/lib/widgets/` 中书架卡片、列表、骨架、搜索历史与弹层组件。
- 保留尺寸断点、页面最大宽度、收藏提示、阅读画布、原图比例和全部交互语义。

### U3. ✅ 后台管理页面（PR #98）

- 调整 `web/src/components/workbench.tsx`、趋势和结果组件的层级、紧凑间距和状态展示。
- 依次覆盖总览/请求、API 调试和书库维护页面；桌面与手机均检查头部、指标、表格、确认框和长内容布局。
- 保持路径、查询参数、轮询、请求确认、维护确认和取消行为不变。

### U4. 收割

- 将最终交付的 Flutter 与 Web 颜色、字号、字重、间距、圆角、组件层级和响应约束更新到 `specs/ui-style.convention.md`。
- 仅当首页导航的公开布局/尺寸契约发生实际变化时，更新 `specs/app-shell.spec.md`；保持规格与已交付实现一致。
- 删除本次 `specs/changes/2026-12-16-flutter-admin-ui-refresh/` 工作记录。

## 验收

- Flutter 浅色/深色和桌面/手机主要屏幕使用统一令牌；收藏仍以粉红色区分。
- 后台深色主题保留 shadcn 中性主题语义，监控/请求/调试/维护页面的文字层级与表面密度一致。
- Flutter 主要正文保持 16sp、辅助文字保持 14sp；后台正文 16px、说明/控件/表格至少 14px。
- 大字号、窄窗口和移动屏幕下无重叠、截断或不可达主要操作；状态信息不只依赖颜色。
- 搜索、收藏、阅读、更新、轮询、调试请求和维护任务行为与原设计相同。
- 按仓库命令执行 Flutter format/analyze、后端 lint/test、Web lint/build；提交前检查版本。

## 规范影响

- 更新：`specs/ui-style.convention.md`。
- 有条件更新：`specs/app-shell.spec.md`（仅在导航尺寸/布局公开约定变化时）。
- 阅读并保持一致：`specs/web-frontend.spec.md`、`specs/backend-pages.spec.md`、`specs/reader.spec.md`、`specs/settings.spec.md`。
