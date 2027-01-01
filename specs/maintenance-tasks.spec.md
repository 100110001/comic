---
status: partial
scope: feature
---

# 后台维护任务

## 职责

为React后台提供受保护的书库健康检查、缺失预览、目录整理预览、同步与章节排序修复，不执行文件移动。HTTP响应遵守code/message/data，保留Flutter接口。写操作复用CLI业务入口及维护锁，并协调当前主进程缓存。

## 接口与访问

- `POST /api/admin/maintenance/jobs` 接受严格正文：预览 `{ operation: "preview-missing" | "preview-organize" | "library-health" }`；同步 `{ operation: "sync", previewId: UUID, confirmed: true }`；排序修复 `{ operation: "fix-chapter-order", confirmed: true }`，不接受路径、命令、环境或其他字段；成功202，data为任务快照。`GET .../jobs` 返回最多20条摘要（无result），`GET .../jobs/:id` 返回单个任务详情。未知或淘汰任务404，非法UUID/正文400，本实例忙或停机409，未知故障固定500。
- 三入口均no-store。MAINTENANCE_TOKEN需32至256字符，否则503；Authorization使用Bearer凭据，固定长度摘要比较，不接受URL凭据。缺失或错误401；有Origin时必须等于请求协议与Host组成的源，否则403，无Origin的持有凭据客户端可调用。不是完整账号或网络隔离机制，反向代理需保持同源判定一致；旧Flutter接口不新增凭据要求。
- 管理凭据不进入响应、请求路径或日志。页面不能读取服务端凭据，需要用户输入，组件卸载或断开后清除，不写浏览器持久存储。

## 执行与结果

- Router负责入口及鉴权，Controller验证并映射HTTP，Service持有进程内任务和固定worker。worker由当前Node执行固定内部文件，开发模式原生运行 `.ts`，构建模式执行 `dist/` 下的 `.js`，不调用shell/npm、不接受外部脚本。开发时仅主服务向 `node --watch` 上报依赖，维护子进程不继承 `WATCH_REPORT_DEPENDENCIES`。stdout/stderr丢弃，结果只走校验后的IPC，不解析终端文本。
- `COMIC_DB_READ_ONLY=1` 时，维护接口仍先校验令牌和来源，允许查询状态，拒绝创建所有任务（含预览），返回 503。命令行可执行只读检查和预览。每个维护批次随写入提交数据库代际，独立命令中断也能让主服务识别已提交的更新。
- 每个服务实例最多一个活动worker，没有无限队列；预览在close确认后释放槽位，写任务还必须完成主服务缓存收尾。正常结果须收到合法且ok=true的result且退出0才标succeeded；错误报告为failed，无完整结果退出为interrupted。读取失败任务本身是成功查询，HTTP200、data.status表达执行结果。
- 任务以UUID标识，startedAt/completedAt使用ISO时间；状态running/finalizing/succeeded/failed/interrupted，stage报告固定业务阶段，mainCache单独报告主服务缓存状态。进程内最多20条，无持久任务恢复、重试或自动重放，服务重启后旧编号404。HTTP断开不取消任务，界面不提供强杀按钮。
- worker V8老生代堆上限512MiB（不是总RSS保证）；30分钟后父进程请求终止。终止未确认时任务interrupted且terminationPending=true，无completedAt，保留槽位并禁止新任务；不能把kill调用当作退出成功。确认close后清除待终止标记。停机停止接收并终止自有维护worker，最多等5秒确认退出与缓存收尾，失败交原停机失败流程处理。主进程致命路径也尝试终止worker；外部强杀时只保证worker能处理IPC断连后退出，不承诺同步文件IO期间立即响应。
- IPC结果最多256KiB，展示最多200个候选/事件并附总数与truncated；标题、作者和相对展示路径可缩短，不把完整绝对库根发给浏览器。超过结果预算为失败，不输出原异常。只读失败复用maintenance.preview安全日志，写操作使用maintenance.write，worker使用独立maintenance-worker日志目录。

## 业务边界

- 书库健康检查在维护锁内只读。仅将 `漫画名/original/章节名/图片` 视为有效层级，缺少容器或章节、额外目录及层级错误的图片标记为异常目录。报告未入库图片、失效索引、无直接图片的磁盘章节与空索引章节（同路径去重）、异常层级、疑似重复目录及纯数字文件名跳号。遇到链接、超过 12 层或无法读取的子目录，列为无法检查，其下索引不推断为缺失。根目录不可用则检查失败或明确报告无法检查。返回各组计数、总异常数、磁盘图片数及最多 200 条相对路径与建议，各组轮流取样并受结果字节预算限制，同一文件可产生多项异常。不生成同步凭据、不执行修复。
- 缺失预览复用导出的previewMissing，在同一维护锁内读取，成功关闭连接后才返回。使用scanComics，不保存scan.json、不导入、不软删除、不保存同步历史、不清缓存。confirmation仍从完整候选生成，展示截断不改变它；blocked表示数量保护，不表示预览执行失败。
- 同步只接受本实例仍保留的成功缺失预览，且数量保护必须未阻止；父进程从记录取校验码，不接受客户端校验码或阈值覆盖。worker在维护锁内复核完整候选，变化时拒绝；保留已提交批次与原ID、收藏、进度语义。失败结果保留database/cache/阶段，失败不承诺回滚。排序修复复用既有持锁入口，不移动原文件。
- 写任务发送前暂停当前主服务缓存；worker所有退出路径（含失败、强制终止、无结果）在close后进入finalizing，整体失效最多3秒，失败或超时永久旁路，迟到成功不解禁。槽位在收尾完成前不释放；未确认worker退出则持续暂停。既有缓存禁用不重置，跨维护周期的旧读取由epoch拒绝，旧generation回填不进入新空间。缓存结果不改变数据库任务状态。多后端实例、独立CLI在线维护以及已经发出的HTTP响应不在本进程协调保证内。
- 整理预览仅配置库根下普通非隐藏漫画目录，固定dryRun=true，复用organizeComic的模拟顺序。结构化事件包括章节迁入 original、散图归章、冲突及固定目录错误，标准结构没有待办项；单目录错误继续其余目录。不会执行移动，不提供把展示计划直接回传执行的入口。
- 整理预览无法冻结文件系统，预览后仍须复核目录，避免与实际整理、扫描或同步并行。

## 后台交互

- `/maintenance` 使用既有shadcn/ui布局、表格和控件。连接后2.5秒互斥轮询任务摘要，隐藏页面暂停周期请求，读取10秒超时，页面卸载取消读取。提交后列表显示任务状态，忽略提交成功前发起的迟到列表响应。任务记录支持全部、进行中、已完成、失败或中断筛选，待终止和缓存收尾归入进行中。筛选只影响列表，互斥判断始终依据完整列表。选中任务单独展示，可收起结果，完成后读取详情；详情错误单独提示、允许重试，不被列表刷新覆盖。
- 任务运行、finalizing、提交中或terminationPending时禁用新任务按钮；状态和结果不承诺逐文件百分比。同步由成功且未被保护阻止的缺失预览打开确认Dialog；排序修复独立确认。取消不提交，确认提示部分更新不自动回滚。实际整理仍只预览。任务退出信息、截断、目录错误及数量保护须明确展示。
- 本功能不增加客户端发版、最低支持版本或数据迁移要求。

## 前后端契约生成

- `backend/src/contracts/maintenance.ts`集中公开任务类型，`contracts/api.ts`登记HTTP契约，任务服务直接使用该类型。输入从Zod的maintenanceInput推导，不独立手写前端请求类型。`npm run types:web`从backend执行，生成`web/types.ts`，页面只导入类型，不加载后端模块。
- 生成器只使用TypeScript编译器分析类型，不启动服务、连接数据库或初始化缓存。backend lint包含`types:web:check`，比较语法结构，允许前后端格式化差异，类型漂移失败。生成文件纳入提交，不手动编辑。
- 维护result由operation区分完整结果，父进程使用同一schema验证IPC；类型不匹配会请求终止并继续既有缓存收尾。列表返回MaintenanceSummary，详情返回MaintenanceJob；前端直接按operation缩窄，不使用unknown结果断言。全API覆盖与生成规则见api-contracts.spec.md。类型检查不替代HTTP运行时校验。

## 可空结果与计数语义

任务详情和创建结果中的 result、completedAt、message、stage、mainCache 无值时明确为 null；列表摘要不包含 result，terminationPending 默认为 false。同步及整理预览可空字段在 schema 输出补齐为 null，历史记录省略字段仍可读取，无需迁移。comicsFixed 为修复封面的漫画数；stage 为最后观察阶段，不等同于最初失败阶段。
