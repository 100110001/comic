---
status: complete
scope: feature
---

# API 输入输出契约

## 职责

公开HTTP类型由backend/src/contracts/index.ts统一导出，生成web/types.ts及docs/API接口清单.md。全量登记routes/root.ts下27个JSON方法（根地址及 /api 下26个）和1个超分文件方法；/static 原图采用文件协议，不能套用业务JSON。详细字段/边界与约束见docs/API字段与响应标准.md。

## 不变量

- 请求类型从实际Zod规则推导原始输入，保留URL字符串与JSON数值的差异；控制器复用规则。数字ID与任务UUID分别定义，TypeScript字符串类型不替代词法、范围和业务归属验证。普通对象保留strip语义，维护对象严格拒绝额外字段。
- JSON成功code=0/message=success/data，唯独 `GET /` 的 message 为“服务运行正常”，错误data=null并使用4xx/5xx；维护创建成功202，其余JSON成功200。已有业务code保留，分页和deletedComicIds仍在顶层。原图繁忙503错误也提供data:null。
- 控制器apiOk按方法/路径约束data及必需附加字段。公开结果不含any、unknown或运行时后端依赖。漫画原始行白名单映射成公开模型；布尔、数字与序列化时间明确，原内部列不因对象展开泄漏。
- 规范字段camelCase，已发布字段兼容别名通过同值派生，不另建重复模型；不在本轮移除别名或改数据结构。Comic、FavoriteResult、ReadingPosition、ProgressVersion、MaintenanceJobBase及Monitor在相应接口复用。维护result按operation关联，IPC也执行同一结果schema验证。
- Web维护和监控页面使用生成类型。类型生成不执行服务、连接DB/Redis或读取漫画库；无自动请求Hook、无新增运行时前端依赖。
- 漫画列表、详情、收藏和最近阅读共用封面契约。`coverUrl` 是按路径段编码的站内 `/static/` 地址，`coverPath` 与 `cover_path` 是同值的未编码虚拟路径，均不返回宿主机路径。无法确定归属或没有封面时三者均为 null。API 缓存按路径配置隔离。

## 生成与检查

- 从backend执行npm run types:web，一次完成类型、接口清单生成及格式化。生成文件入库，禁止手改；backend lint中的types:web:check比较类型语法树与接口清单，格式工具差异不误报，字段漂移失败。
- 静态检查当前app API根挂载、routes中的方法/路径及controller响应key。JSON路由必须使用公开响应契约，未登记/重复/错误路径会失败；数组路径、route链式、all等不支持形式明确报错。新增注册写法须先扩展检查，不允许静默漏项。API业务注册集中于routes顶层，app现有正文解析中间件不算独立接口。
- API清单从同一登记生成，手册只补TypeScript不能表达的范围、词法和兼容语义，不复制一套模型。文件接口允许HEAD、206、304及发头后断流；静态落空可能为HTML，管理页面和构建资源由独立 Web 服务负责。

## 兼容与验证

旧Flutter读取的snake_case及true/1收藏兼容已核对；新版统一boolean并新增camelCase。无客户端发版或最低版本调整、无数据迁移，本轮未部署。旧分页布局和超分未知任务imageId=0/failed哨兵保持；不把多维维护结果合成单一成功值。

现有后端/Flutter/Web门禁与临时隔离验证覆盖字段映射、输入规则、维护结果、类型错误编译拒绝和路由/生成物漂移。未连接真实业务库、未执行真实维护、无新增测试文件。

## 无值与出口校验

响应模型的可空字段始终存在，以 null 表示暂无值；输入可选字段仍可省略，摘要投影不携带详情 result。已知布尔状态使用 true/false。内部未赋值状态在出口归一化，不将 undefined 暴露为响应契约。

ComicSummary 复用漫画身份、标题、作者、封面。出口验证整数范围、布尔、文本与时间，非法值进入安全错误响应；不把坏值强转为 0、false、NaN 或占位字符串。阅读进度 revision 从数据库读取后先验证并转为数字，再比较及递增；只有不存在进度记录时默认 0。

生成器使用后端已有格式化依赖，Web Oxfmt 排除 types.ts，Oxlint 和 TypeScript 检查仍覆盖它。文件查询契约包含缓存代际 g 与历史 v。

生成与漂移检查递归验证 ApiEndpoints 的 JSON response 类型：禁止可选响应属性及 undefined/void，包括嵌套、数组、元组、字典和联合分支；错误定位接口与字段。循环引用有界处理，联合分支可拥有不同字段。输入可选参数与文件协议不受此规则约束。此检查验证类型声明，不代替运行时出口校验。

章节图片dimensions在业务读取前校验；非法输入返回400且不因数据库故障变成500，带dimensions的响应继续no-store。

## 接口版本兼容

健康检查追加系统版本与统一最低版本。业务请求版本头、历史服务过渡期、HTTP 400 和 412 的处理遵循[双向兼容检查](versioning.convention.md#双向兼容检查)。先于响应缓存执行，拒绝响应禁止缓存。
