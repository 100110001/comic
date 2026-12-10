---
status: partial
scope: feature
---

# 后台维护任务

## 职责

为React后台提供受保护的缺失预览和目录整理预览，不执行同步、排序修复或文件移动。HTTP响应遵守code/message/data，保留Flutter接口。写操作仍是待实现能力，必须先处理主进程与维护进程的缓存失效协调。

## 接口与访问

- `POST /api/admin/maintenance/jobs` 只接受严格正文 `{ operation: "preview-missing" | "preview-organize" }`，不接受路径、命令、环境或其他字段；成功202，data为任务快照。`GET .../jobs` 返回最多20条摘要（无result），`GET .../jobs/:id` 返回单个任务详情。未知或淘汰任务404，非法UUID/正文400，本实例忙或停机409，未知故障固定500。
- 三入口均no-store。MAINTENANCE_TOKEN需32至256字符，否则503；Authorization使用Bearer凭据，固定长度摘要比较，不接受URL凭据。缺失或错误401；有Origin时必须等于请求协议与Host组成的源，否则403，无Origin的持有凭据客户端可调用。不是完整账号或网络隔离机制，反向代理需保持同源判定一致；旧Flutter接口不新增凭据要求。
- 管理凭据不进入响应、请求路径或日志。页面不能读取服务端凭据，需要用户输入，组件卸载或断开后清除，不写浏览器持久存储。

## 执行与结果

- Router负责入口及鉴权，Controller验证并映射HTTP，Service持有进程内任务和固定worker。worker由当前Node执行固定内部文件，开发模式显式加载ts-node，构建模式执行dist，不调用shell/npm、不接受外部脚本。stdout/stderr丢弃，结果只走校验后的IPC，不解析终端文本。
- 每个服务实例最多一个活动worker，没有无限队列；只有close确认后释放槽位。正常结果须收到合法result且退出0才标succeeded；错误报告为failed，无完整结果退出为interrupted。读取失败任务本身是成功查询，HTTP200、data.status表达执行结果。
- 任务以UUID标识，startedAt/completedAt使用ISO时间；状态running/succeeded/failed/interrupted。进程内最多20条，无持久任务恢复、重试或自动重放，服务重启后旧编号404。HTTP断开不取消任务，界面不提供强杀按钮。
- worker V8老生代堆上限512MiB（不是总RSS保证）；30分钟后父进程请求终止。终止未确认时任务interrupted且terminationPending=true，无completedAt，保留槽位并禁止新任务；不能把kill调用当作退出成功。确认close后清除待终止标记。停机停止接收并终止自有预览worker，最多等3秒确认，失败交原停机失败流程处理。主进程致命路径也尝试终止worker；外部强杀时只保证worker能处理IPC断连后退出，不承诺同步文件IO期间立即响应。
- IPC结果最多256KiB，展示最多200个候选/事件并附总数与truncated；标题、作者和相对展示路径可缩短，不把完整绝对库根发给浏览器。超过结果预算为失败，不输出原异常。只读失败复用maintenance.preview安全日志，worker使用独立maintenance-worker日志目录。

## 业务边界

- 缺失预览复用导出的previewMissing，在同一维护锁内读取，成功关闭连接后才返回。使用scanComics，不保存scan.json、不导入、不软删除、不保存同步历史、不清Redis。confirmation仍从完整候选生成，展示截断不改变它；blocked表示数量保护，不表示预览执行失败。
- 整理预览仅配置库根下普通非隐藏漫画目录，固定dryRun=true，复用organizeComic的模拟顺序。结构化事件包括上移、空目录移除、归章、冲突、跳过及固定目录错误；单目录错误继续其余目录。不会执行移动，不提供把展示计划直接回传执行的入口。
- 整理预览当前不持MySQL维护锁，文件系统快照并非原子；不要与CLI实际整理、扫描或同步并行。进程内单worker不等于全局维护互斥。后续实际整理必须补跨入口互斥、计划复核及索引协调。

## 后台交互

- `/maintenance.html` 使用既有shadcn/ui布局、表格和控件。连接后2.5秒互斥轮询任务摘要，隐藏页面暂停周期请求，读取10秒超时，页面卸载取消读取。提交后列表显示任务状态，完成后读取详情；详情错误单独提示、允许重试，不被列表刷新覆盖。
- 预览运行、提交中或terminationPending时禁用新任务按钮；状态和结果不承诺逐文件百分比。同步、排序执行和实际整理显示未开放说明。任务退出信息、截断、目录错误及数量保护须明确展示。
- 本功能不增加客户端发版、最低支持版本或数据迁移要求。
