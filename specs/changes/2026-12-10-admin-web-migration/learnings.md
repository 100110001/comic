# 实施记录

- 已核实基线为 master 的 1b998ad；两个无关未跟踪项保留。
- CI 存在用户保留的范围实验，不在迁移中纠正。
- 官方 shadcn CLI 已生成 Table、Tabs、Select、Dialog、Input、Textarea、Label。
- U1：总览与请求缓存完成，采用 Oxlint 1.97.0、Oxfmt 0.82.0（用户新要求），保留 tsc。Web lint/build、backend lint/42测试、Flutter format74文件/analyze/164测试通过。隔离浏览器验证分类链接、SQL与连接观测、HTML样式文本安全显示，以及明细搜索不影响路由汇总。自审发现官方CLI默认引入外部cn，已移除并沿用本地工具；无业务数据访问。
- U2：迁移超分和调试页，完整保留25项接口目录。按用户追加要求采用 React Router 路由表/共享布局与 NavLink，采用 shadcn 默认中性深色和 Checkbox/Slider，统一浏览器控件样式。全套门禁通过（后端42、Flutter164）。隔离浏览器验证 query选中、两图加载、原图200%为1280×1920、键盘分栏58%/图片分割51%、390px窄屏无整页溢出、写请求取消及Escape无PUT记录、无效JSON、422中文正文46字节、二进制4字节，以及正文读取30016ms超时。自审：滑杆thumb补中文名称；交互式窗口分隔器局部说明保留separator角色，未禁用其他可访问性规则。
