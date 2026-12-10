---
status: complete
scope: feature
---

# 独立后台 Web 管理端

## 职责与边界

- `web/` 是独立 React、TypeScript、React Router、Vite 工程，使用 Tailwind CSS 与官方 shadcn/ui 本地组件源码；依赖由独立 pnpm 锁文件管理。Flutter 与业务后端保持各自目录和 API 合同。
- `/`、`/requests.html`、`/super-resolution-monitor.html`、`/api-debug.html` 分别提供总览、请求缓存、超分监视和 API 调试。完整交互与统计语义见 `backend-pages.spec.md`、`backend-observability.spec.md` 和 `super-resolution.spec.md`。
- `routes.tsx` 集中定义页面与导航元信息；新增 `/maintenance.html` 的任务预览交互遵循maintenance-tasks.spec.md。公共布局使用 NavLink 和 Outlet，页面使用 Link 进行内部跳转。历史 URL、query、前进后退和直接刷新可用。页面路径或定位查询变化时重建页面状态，卸载会取消在途读取；未知前端路径显示不存在，不伪装为总览。
- 页面位于 `pages/`；类型、接口目录、格式化和轮询在 `lib/`；公共展示及图片预览在 `components/`。不把业务访问、DOM 拼装和页面导航混入官方 UI 组件。

## 读取与交互生命周期

- 总览和请求页5秒读取看板快照，超分页2秒读取监视快照；单页读取互斥，隐藏页面不发起周期读取，支持暂停、手动刷新和恢复时立即读取。
- 所有监视读取使用 no-store，10秒超时覆盖网络与正文读取；失败保留已有值并提示过时，首次失败没有伪造零值。页面离开时取消在途请求，迟到结果不写回新页面。
- 累计值和保留窗口保持原后端含义。路由汇总使用后端 P95 与排序，不根据明细搜索重新计算；缺失旧字段显示未采集/未提供。趋势以快照时间为基准。
- 超分预览只接受同源 `/static/` 或 `/api/super-resolution/files/` 地址，不接受带用户信息的 URL。选择按请求 ID 保留，淘汰后清空预览；图片状态按请求、处理状态及两个地址隔离，旧加载事件不能改变新预览。
- 增强图实际加载成功且原图可用后才启用对比；两图共用原图自然尺寸坐标。支持原图/增强图/滑块对比、适应宽高及100%/200%/400%，容器大小变化自动重算。切换记录或处理状态变化保留查看模式、缩放及分割位置，图片加载状态独立重置。
- 超分监视不提交任务或清理缓存。调试页接口目录按五类组织；选择只填表，非GET冻结配置后通过 Dialog 确认；30秒超时含正文读取。用户可取消等待，但不能据此推断服务端写操作已撤销。
- 动态路径、文件名、错误及响应都以文本呈现。响应内容大小采用实际字节；图片和通用二进制只显示类型与大小，不注入 HTML。

## 样式与可访问性

- 使用 shadcn/ui 默认中性深色主题和组件样式，颜色引用 CSS 主题令牌，组件共用本地 `cn`；不依赖外部字体、图标服务或 CDN。
- Tailwind Preflight 统一浏览器默认边距、盒模型与表单基础样式；系统字体，正文16px，说明、控件和表格至少14px。Select、Checkbox、Slider、Dialog 等由 shadcn/Radix 提供一致交互。
- 导航提供当前页状态，窄屏展开按钮的 aria-expanded 与可见状态同步；输入、滑杆、关闭与操作按钮提供中文名称，焦点可见，减少动画偏好得到尊重。
- 长表格只在自身容器滚动；超分桌面默认60:40分栏，列表/预览各保留最小宽度，可用指针和方向键/Home/End调整；窄屏纵向布局隐藏分隔条。图片像素缩放在预览内部滚动。

## 开发、检查与部署

- 命令从 `web/` 执行。开发绑定127.0.0.1:5173，preview绑定127.0.0.1:4173；端口占用时失败，不自动换端口或清理占用者。
- 开发代理只转发 `/api` 和 `/static`，默认127.0.0.1:8888；本机 ADMIN_PROXY_TARGET 可覆盖目标，配置只在 Vite 服务端使用，不注入浏览器。preview无业务代理，开发/预览均非生产服务。
- lint依次执行Oxfmt格式检查、Oxlint（含TypeScript、React Hooks、可访问性）和tsc类型检查；警告使检查失败。fix先自动修复再格式化；build先类型检查再输出dist，不发布源码映射。本机配置、依赖和产物不提交。
- CI独立web-check执行冻结安装、lint、build，并验证入口资源存在且无源码映射；不改变既有Flutter/后端范围实验。
- 从backend执行build:admin先构建Web再编译后端；后端build/test仍可独立执行。部署保留backend与web同级关系，同时交付web/dist，不需要客户端发版或数据迁移，最低支持版本不变。
- 后端按模块目录定位web/dist，四个白名单页面入口返回index.html且no-store。只有/assets挂载构建资源，禁止目录索引、隐藏文件及目录跳转，内容哈希资源可长期缓存。
- 不设置生产通用SPA回退：未知API、static原图、超分文件及不存在的assets仍返回相应错误，源码、配置和仓库目录不公开。管理端index.html缺失时页面返回中文503；业务API不因此停用。

- 全部API公开类型使用后端生成的`web/types.ts`，生成与漂移检查见api-contracts.spec.md。维护与监控页面直接引用生成类型，监控不再维护一份手写响应模型。该文件只含类型，不将后端运行时引入浏览器。

## 生成类型的格式所有权

backend 的 npm run types:web 完成所有登记 API 的类型与清单生成并格式化。web/types.ts 禁止手改，由 Web Oxfmt 排除，但仍参与 Oxlint 和 TypeScript 检查。页面按生成的 T | null 处理暂无结果与指标。
