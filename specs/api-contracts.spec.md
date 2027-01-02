---
status: complete
scope: feature
---

# API 输入输出契约

## 职责

`backend/src/contracts/index.ts` 统一导出 `routes/root.ts` 下的公开 HTTP 类型，生成 `web/types.ts` 和[接口清单](../docs/API接口清单.md)。`/static` 原图遵循文件协议。各字段的词法、范围与兼容约束见[字段与响应标准](../docs/API字段与响应标准.md)。

## 不变量

除[浏览器导入队列](maintenance-tasks.spec.md#浏览器导入队列)的两条专用 POST 路由外，正文按下述通用上限解析。工作台先鉴权，再读取最多 16 MiB 的 UTF-8 JSON 清单或最多 64 MiB 的单张二进制图片。

- 无正文的取消收藏请求允许省略 `Content-Length`。分块传输与定长正文使用相同的 100 KiB 上限，超限请求在进入业务处理之前返回 413。
- Hono 按顺序处理请求标识、跨域预检、请求观测、API 版本、正文与路由。健康和就绪探针保留版本豁免。客户端使用登记路径的大小写、未压缩 UTF-8 JSON。版本不兼容优先返回 412，正文超过 100 KiB 返回 413，JSON 字符集不支持返回 415，非法字节或格式错误返回 400。
- 只读模式拒绝进度和收藏写入、打开目录以及维护写入和导入任务，返回 503。维护令牌与来源校验优先，仍可查询任务、执行体检和维护预览、检查数据库与校验和下载快照。

- 请求类型从实际Zod规则推导原始输入，保留URL字符串与JSON数值的差异；控制器复用规则。数字ID与任务UUID分别定义，TypeScript字符串类型不替代词法、范围和业务归属验证。普通对象保留strip语义，维护对象严格拒绝额外字段。
- JSON 成功响应包含 `code=0`、`message` 和 `data`。`message` 默认为 `success`，仅 `GET /` 使用“服务运行正常”。创建维护任务成功返回 HTTP 202，其余 JSON 成功响应返回 200。分页字段和 `deletedComicIds` 位于顶层，不得覆盖保留字段。
- JSON 错误保留各接口的 HTTP 4xx/5xx 状态和业务码，`data=null`，包括原图繁忙时的 503。通过前置中间件后仍未匹配的 `/api` 路径或方法返回 404、`code=1` 和“接口不存在”，禁止缓存。HEAD 仅返回响应头。文件、204 和 304 响应不强制包装 JSON。
- 控制器apiOk按方法/路径约束data及必需附加字段。公开结果不含any、unknown或运行时后端依赖。漫画原始行白名单映射成公开模型；布尔、数字与序列化时间明确，原内部列不因对象展开泄漏。
- 规范字段使用 `camelCase`，已发布的兼容别名从同一值派生。各接口复用 `Comic`、`FavoriteResult`、`ReadingPosition`、`ProgressVersion`、`MaintenanceJobBase` 和 `Dashboard`。维护结果按 `operation` 区分，进程间通信复用同一结果校验规则。
- Web维护和监控页面使用生成类型。类型生成不执行服务、连接数据库或读取漫画库；无自动请求Hook、无新增运行时前端依赖。
- 漫画列表、详情、收藏和最近阅读共用封面契约。`coverUrl` 是按路径段编码的站内 `/static/` 地址，`coverPath` 与 `cover_path` 是同值的未编码虚拟路径，均不返回宿主机路径。无法确定归属或没有封面时三者均为 null。API 缓存按路径配置隔离。
- 最近阅读在前 10 部返回全书话数和页数，其余返回 null。客户端兼容缺少统计的旧响应，缺少话数时不显示卡片的话数和页数。
- 详情 `chapters` 各项返回 `imageCount`（本话张数）及 `previewUrl`（按页码、图片 ID 排序的首图站内地址）。空章节或路径无法归属时预览地址为 null。旧服务缺少字段时客户端省略对应信息。

## 生成与检查

- 从backend执行npm run types:web，一次完成类型、接口清单生成及格式化。生成文件入库，禁止手改；backend lint中的types:web:check比较类型语法树与接口清单，格式工具差异不误报，字段漂移失败。
- 静态检查Hono 应用的 API 根挂载、routes中的方法/路径及controller响应key。JSON路由必须使用公开响应契约，未登记/重复/错误路径会失败；数组路径、route链式、all等不支持形式明确报错。新增注册写法须先扩展检查，不允许静默漏项。API业务注册集中于routes顶层，app现有正文解析中间件不算独立接口。
- API清单从同一登记生成，手册只补TypeScript不能表达的范围、词法和兼容语义，不复制一套模型。原图传输允许HEAD、206、304及发头后断流；静态落空返回禁止缓存的 JSON 404，管理页面和构建资源由独立 Web 服务负责。

## 客户端兼容

- 保留旧 Flutter 读取的 `snake_case` 别名。收藏状态统一输出布尔值，保留旧分页布局。
- 维护任务状态、数据库提交和主服务缓存结果分别表达，详见[执行与结果](maintenance-tasks.spec.md#执行与结果)。

## 无值与出口校验

响应模型的可空字段始终存在，以 null 表示暂无值；输入可选字段仍可省略，摘要投影不携带详情 result。已知布尔状态使用 true/false。内部未赋值状态在出口归一化，不将 undefined 暴露为响应契约。

漫画查询支持精确 author 和 sort=updated，漫画响应新增可空 latestChapterAt。进度 position 包含 chapterId、pageNumber 和可空 imageId。版本查询无记录时 position 为 null。详情与最近阅读携带阅读版本。保存响应 requestedPageNumber 为请求下标，pageNumber 为按 imageId 校正后的当前下标。旧请求省略 imageId 时清空原图关联并沿用请求下标。维护任务新增只读 library-health，分组与样例见[维护任务](maintenance-tasks.spec.md)。

ComicSummary 复用漫画身份、标题、作者、封面。出口验证整数范围、布尔、文本与时间，非法值进入安全错误响应；不把坏值强转为 0、false、NaN 或占位字符串。阅读进度 revision 从数据库读取后先验证并转为数字，再比较及递增；只有不存在进度记录时默认 0。

生成器通过 Oxfmt 的 Node.js 接口格式化输出，格式化失败时停止生成。Web Oxfmt 排除 types.ts，Oxlint 和 TypeScript 检查仍覆盖它。

生成与漂移检查递归验证 ApiEndpoints 的 JSON response 类型：禁止可选响应属性及 undefined/void，包括嵌套、数组、元组、字典和联合分支；错误定位接口与字段。循环引用有界处理，联合分支可拥有不同字段。输入可选参数与文件协议不受此规则约束。此检查验证类型声明，不代替运行时出口校验。

## 章节图片参数

先校验章节 ID。ID 合法且请求带 `dimensions` 时，在读取业务数据前设置 `Cache-Control: no-store` 并检查参数格式。格式错误直接返回 400，图片归属仍需结合章节数据判断。

## 接口版本兼容

`GET /api/health` 返回 `version` 与 `minimumSupportedVersion`。健康、就绪和直接图片请求豁免版本头。其他 `/api` 请求先执行[双向兼容检查](versioning.convention.md#双向兼容检查)，再解析正文、匹配业务路由和读取缓存。版本声明无效返回 400，版本不兼容返回 412，两者均禁止缓存。即使路径不存在，也可能先收到版本错误。
