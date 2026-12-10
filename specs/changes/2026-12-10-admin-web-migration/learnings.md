# 实施记录

- 已核实基线为 master 的 1b998ad；两个无关未跟踪项保留。
- CI 存在用户保留的范围实验，不在迁移中纠正。
- 官方 shadcn CLI 已生成 Table、Tabs、Select、Dialog、Input、Textarea、Label。
- U1：总览与请求缓存完成，采用 Oxlint 1.97.0、Oxfmt 0.82.0（用户新要求），保留 tsc。Web lint/build、backend lint/42测试、Flutter format74文件/analyze/164测试通过。隔离浏览器验证分类链接、SQL与连接观测、HTML样式文本安全显示，以及明细搜索不影响路由汇总。自审发现官方CLI默认引入外部cn，已移除并沿用本地工具；无业务数据访问。
