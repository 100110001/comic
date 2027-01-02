# API 字段与响应标准

## 唯一来源与覆盖

- [接口清单](API接口清单.md)与`web/types.ts`由`backend/src/contracts/index.ts`公开类型生成，覆盖`routes/root.ts`挂载的JSON 接口。前端使用`import type`，不加载后端代码。
- `contracts/inputs.ts`、`utils/image-input.ts`、`utils/route-input.ts`、`contracts/maintenance-input.ts`保存实际请求校验规则，公开输入从`z.input`推导，区别于转换后的业务参数。维护结果schema同时校验IPC和生成类型，同步历史复用同一schema。
- `contracts/api.ts`登记方法、路径、params/query/body/data/顶层附加字段，控制器用`apiOk`受该契约约束。缺少分页等必需字段会编译失败。其他服务以返回注解复用公开类型，数据库原始行通过出口映射，不直接作为公开类型。
- 在 `backend/` 运行 `npm run types:web` 生成并格式化类型和清单。`npm run lint` 会校验生成物、根挂载位置、方法、路径与控制器响应键。生成过程不启动服务或打开数据库，生成类型禁止使用 `any`、`unknown` 和后端导入类型。
- 检查器从 `app.ts` 开始，按 Hono 的 `.route()` 追踪导入的子路由。业务接口使用顶层方法和字符串路径，新增注册方式前要扩展检查器。清单只列 JSON 业务接口，排除原图、自动处理的 HEAD 和跨域预检 OPTIONS。

## 统一字段规则

- 新公开字段使用camelCase。ID、计数、页码为JSON数字；收藏状态为boolean；时间为序列化字符串，无法提供的时间明确null，不输出Date对象。可选字段表示未提供；null表示字段存在但值不可用。
- 漫画封面优先使用 `coverUrl`，以响应所属服务器解析，不能重复编码。例如 `/static/Book%201/01.jpg`。兼容字段 `coverPath` 和 `cover_path` 返回 `/comic/Book 1/01.jpg` 这样的虚拟路径，不能直接交给文件系统。没有可用封面时均为 null。
- 漫画其他规范字段为 createdAt、latestChapterAt、chapterCount、imageCount；章节顺序 sortOrder；最近阅读 chapterId、chapterTitle、pageNumber、imageId、revision、updatedAt，前 10 部另附全书 chapterCount 和 imageCount，其余为 null；作者 comicCount、createdAt。精确结构见生成类型。
- 历史snake_case字段暂保留兼容，由同一规范值派生，标注deprecated；不接受两份不同值。历史客户端读取的字段不删除，时间别名也保留原HTTP兼容。新调用方只使用camelCase。移除别名需要另行评估客户端版本。
- 列表、随机、收藏与详情的favorited统一boolean；当前Flutter同时识别true和1。计数转成number，原始数据库中未公开的列不通过对象展开泄漏。
- 分页pageOffset/pageSize/total以及最近阅读deletedComicIds保持响应顶层，不再额外在data内复制；pageOffset是从1开始的页号，不是SQL偏移量。
- `preview-import` 返回目录分页或候选状态、章节样例和复制量，`import-selected` 返回逐本复制量、成功状态和原因。任务摘要的 `progress` 为当前序号、总本数、已校验及计划复制字节数，无进度时为 `null`。列表仅在 `imports=1` 时包含这两种任务。
- 维护结果按operation区分：library-health 含磁盘图片数量、异常分组、样例和截断标志，preview-missing含候选/保护/确认码；preview-organize含建议事件；sync含数据库与缓存阶段、耗时、历史运行编号；fix-chapter-order含修复计数。任务尚未完成或异常退出且没有结果时，详情中的 `result` 为 `null`。查询摘要省略 `result`。

## 输入约束

| 参数 | 规则 |
| --- | --- |
| 漫画/章节路径id | 正安全整数的ASCII十进制字符串，可有前导零；不允许指数、符号、空白、小数、重复参数或数组 |
| 维护任务id、同步previewId | UUID；与数字ID独立schema |
| pageOffset/pageSize | 查询字符串，规则同正ID；列表默认1/20，普通最多100、随机列表最多500；random 端点默认 30、最多 100 且不缓存；合法超大页大小截断，实际偏移需安全整数 |
| keyword/random/sort | keyword单字符串trim默认空；random仅0/1默认0；sort仅title/recent/updated默认title，random优先 |
| seed | random=1时验证十进制安全整数，可负数/零；不允许指数、空白、小数、加号。非random时忽略，不改变旧语义 |
| progress请求体 | chapterId接受正整数或十进制字符串；pageNumber接受0～65535整数或十进制字符串；expectedRevision可选JSON整数0～4294967295。imageId 可省略，提供时为 1～4294967295 的 JSON 整数。四个数值字段拒绝JSON指数原文，7.0仍兼容，字符串7.0不接受 |
| 列表查询 author | 单字符串，trim 后 1～200 个 UTF-16 单元，精确匹配作者 |
| 收藏正文 author | 字符串trim后1～100个Unicode码点，保留内部空白和大小写 |
| dimensions | 逗号分隔1～11个不重复正安全整数图片ID，必须属于该章节；先校验格式，格式非法返回 400，再读取章节并检查图片归属 |
| 维护创建请求 | 严格对象，operation决定字段；sync必须previewId及confirmed:true；fix-chapter-order必须confirmed:true；preview-import 需 mode、trail 和 offset，import-selected 需 previewId、selected 和 confirmed:true，其他预览只有 operation；未知字段拒绝 |
| 导入工作台 | POST `/api/admin/maintenance/workspace` 使用 `application/json`，上限 16 MiB。`uploads/:id/:index` 使用 `application/octet-stream`，单图上限 64 MiB。配置凭据时认证，否则仅支持回环同源浏览器并要求 `X-Comic-Workbench: 1`。只读模式禁用。成功返回 200，超限返回 413，媒体类型不匹配返回 415 |
| 旧版本机选目录 | `POST /api/admin/maintenance/pick` 无正文，本机同源且有交互桌面，已配置维护凭据时须认证。取消返回空值，成功返回 rootId 和只限本次导入的临时 Bearer 凭据 session，最长有效一小时 |
| 维护凭据 | Authorization: Bearer；服务端MAINTENANCE_TOKEN需32～256字符。不得放URL；浏览器Origin存在时要求同源 |

普通历史正文保留Zod strip行为，未知字段忽略；普通查询未使用的字段忽略，不一刀切改为strict。没有业务正文的操作不会读取任意命令或目录。类型中的never表示不要求业务参数，不表示运行时必然拒绝所有额外内容。

Hono 保留同名查询参数的多个值，交给各接口的校验规则处理。列表在读取 Keyv 缓存前校验参数，缓存键和查询共用规范化后的值。未指定种子的随机列表跳过缓存，`seed=0` 是有效种子。关键词搜索保留 SQLite `LIKE` 的通配符语义。

Node.js 24 的 JSON 解析器通过 `reviver` 的原始数值上下文识别指数写法。重复属性取最后一个值。语法校验通过后仍需检查章节和图片归属、文件路径及版本。

进度版本查询返回 revision 和可空 position。保存时校验图片的章节归属，requestedPageNumber 回显请求下标，pageNumber 返回当前图片实际下标。旧客户端未传 imageId 时清空图片关联。进度版本查询与保存使用相同的漫画 ID 规则。`expectedRevision` 不接受字符串或 `null`。版本冲突返回 409，不写入或失效缓存。客户端需核对确认中的漫画、章节、页码和递增后的版本。页码校正时还要核对原图 ID 与请求下标，再清除对应的待同步断点。详见[进度条件写入](../specs/reading-history-and-favorites.spec.md)。

## 响应与错误

根地址 `GET /` 返回 HTTP 200，`code=0`、`message="服务运行正常"`，data 仅含后端包名 name 和版本 version。数据库就绪状态请查询 `/api/ready`。

`/api` 下 JSON 成功统一`{code:0,message:"success",data}`，维护创建HTTP202，其他成功HTTP200。失败统一`{code:number,message:string,data:null}`且HTTP为4xx/5xx；code!=0，历史业务code=1和就绪/繁忙code=503保留，不把HTTP状态复制成另一套新业务码。X-Request-Id是响应头，不重复进正文。

- 除健康和就绪探测外，`/api` 先检查客户端版本，再处理正文。版本声明无效返回 400，版本不兼容返回 412。参数或正文格式错误返回 400，正文超过 100 KiB 返回 413。
- 漫画、章节或图片不存在返回 404，进度版本冲突返回 409，未预期的依赖故障返回 500。
- `COMIC_DB_READ_ONLY=1` 时，收藏变更、阅读进度写入、打开原目录和创建维护任务均返回 503。维护接口先验证令牌和来源，仍可查询任务状态。
- readiness数据库不可用503，不等于进程存活失败。缺失进度的版本是0，空列表是[]，没有详情404，不把这些状态混成null成功。
- 维护认证401、跨源403、凭据未配置503；UUID非法400，未知/淘汰任务404，忙/停止/不合格预览409；其他维护故障500。
- 维护执行失败通过成功查询响应中的任务status/message/result表达，不将查询任务的HTTP200误解为执行成功；部分提交不自动回滚，mainCache单独表达缓存结果。
- 已有安全错误信息策略不变，不输出SQL、凭据或原始异常。字段/类型标准化不保证所有服务端异常都已按业务原因细分。

## 非JSON边界

`/static/*` 使用 GET 传输原图，支持 HEAD、条件请求 304 和单段范围请求 206。文件不存在或路径越界返回 404，范围不可满足时返回 416 并保留 `Content-Range`。队列已满或等待超时返回 503 和 `Retry-After: 1`。这些失败在响应头写出前均返回禁止缓存的 JSON，`data` 为 `null`。HEAD 不含正文。传输开始后若发生错误，服务断开连接。

管理页面和 `/assets/` 构建资源由独立 Web 服务提供，不属于后端 API。

## 共用响应结构

| 返回场景 | 共用结构 | 保留区别的原因 |
| --- | --- | --- |
| 所有JSON接口 | ApiResponse与JsonEndpoint | data按接口不同，错误data为null |
| 列表、随机、收藏、详情 | Comic；详情扩展ComicDetail | 详情包含章节/进度，列表不重复传重数据 |
| 收藏和取消收藏 | FavoriteResult，加漫画/作者身份 | 动作结果仅favorited不同；身份字段不能互换 |
| 打开目录、阅读版本、保存进度 | ComicIdentity、ProgressVersion、ReadingPosition | 版本查询不伪造未知阅读位置 |
| 维护列表、创建与详情 | MaintenanceSummary、MaintenanceJobBase、按operation绑定的result | 摘要不重复传完整候选，详情结果按操作准确缩窄 |
| 漫画分页与随机结果 | Pagination及其子集 | 随机抽样没有下一页语义，不伪造pageOffset |

主服务缓存、维护任务生命周期和同步数据库提交结果是不同维度，不合并成一个success；实际可能数据库已完成而缓存失败。同步历史中的message仍保留审计语义，页面只展示一次失败提示。

## 无值与字段合并规则

- 响应模型中已定义但暂无值的字段明确返回 `null`，例如维护任务的 `result`、`completedAt`、`message` 和未采集的指标；前端类型使用 `T | null`。不使用 `undefined` 让 JSON 序列化悄悄删除字段。
- 可选请求参数仍可省略。列表摘要不包含详情 `result`，属于不同模型的明确投影；不为所有接口塞入无关字段。已知否定状态仍使用 `false`，如 `terminationPending`。
- 历史同步记录缺少可空字段时读取为 `null`，不要求修改历史文件。内部状态允许暂时未赋值，输出边界负责补齐。
- 漫画与最近阅读复用 `ComicSummary`；旧客户端字段别名从规范字段同值派生，暂不删除。非法 ID、计数、布尔和时间值会进入错误响应，不伪造成功数据。数据库返回的数字字符串 revision 先验证转为数字，再比较和递增。
- 章节排序修复的 `comicsFixed` 表示修复封面的漫画数；维护 `stage` 是最后观察到的阶段，不保证就是最初失败阶段。

Web 的 Oxfmt 排除生成的类型文件，类型检查和 Oxlint 仍会检查它。生成命令及后端 lint 会拒绝响应中的可选字段（`field?`）、`undefined` 和 `void`，并报告接口与字段位置。检查覆盖嵌套对象、数组、字典和联合类型。运行时仍须验证实际数据。
