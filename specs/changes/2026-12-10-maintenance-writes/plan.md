# 实施计划

U1：添加主进程缓存维护租约（暂停+本地epoch），结束时整体失效预算3秒，失败/超时保持永久旁路，既有禁用不复位；抽离sync和fix入口，CLI加guard，返回结构化结果。保留历史输出与参数失败规则。

U2：严格Zod新增sync（previewId+confirmed=true）及fix（confirmed=true）；同步只能使用本实例成功、未超阈值的预览校验码。worker报告阶段及结构化结果；所有写worker退出后由主进程finalizing完成缓存收尾，再释放槽位。stop等待同一activeDone，未确认退出保持暂停。页面确认Dialog、结果与主缓存状态分别展示。

## Spec Impact

maintenance-tasks、import-pipeline、backend-observability、backend-pages与使用文档及路线。每单元七门禁与临时隔离验证，不新增测试文件、不连接真实DB/Redis。测试跨维护缓存迟到读取/回填、失败/超时晚成功、既有禁用、close后占位/停机、CLI副作用/部分提交、确认参数与页面流程。无旧客户端或数据结构变化，无客户端发版、最低版本不变，无迁移；多后端实例与独立CLI在线写的协调不由本步覆盖。
U1已完成：随本地提交 feat: 建立维护缓存协调与可调用入口；U2已完成并验证，随本地提交“feat: 接入维护写任务并生成前端接口类型”。

U2补充：后端公开维护契约与Zod推导请求生成web/types.ts；页面只import type；backend lint检查生成物漂移，生成不运行服务。保留任务result的unknown字段边界，页面仍检查HTTP结果。
