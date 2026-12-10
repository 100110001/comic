U1审查：必须用epoch识别跨完整维护周期的旧读，不能只用paused布尔；旧generation回填仍写旧namespace。既有disabled不得复位。结束函数幂等、3秒总预算，迟到成功不解禁。导出入口保留正文失败优先收尾，阶段观察异常被隔离。缓存5组与导出7组临时验证、七门禁通过，无真实DB/Redis。

U2审查与验证：send同步抛错可能泄漏槽位，改为中断并等待close；finalizing覆盖stage会丢失失败阶段，收尾后恢复workerStage。成功、部分失败、无结果、超时、发送失败均在close后等待同一租约，stop复用activeDone。fork失败无租约，未确认kill保持暂停与占位。固定worker替身验证sync/fix成功失败分发与安全信息，实际HTTP整理预览继续不改文件。

类型生成审查：Zod推导请求，服务引用公开Job；TypeScript编译器静态分析，不加载业务模块。接口声明保留结构，请求别名展开，无新依赖。格式器插入前导联合竖线和末尾分号导致token比较误报，改为比较AST；刻意把confirmed:true改为false时漂移检查失败，恢复格式化文件通过。result仍unknown，不宣称全部结果强类型。

验证：缓存5组、导出7组、维护生命周期8组、worker分发4组、类型漂移2组、实际临时HTTP预览鉴权与无文件变更通过。隔离浏览器确认取消不建任务，同步与排序确认执行、阶段/结果/缓存展示通过。backend lint/42测试、web lint/build、Dart74文件无变化、Flutter analyze/164测试通过。无新增测试文件，无真实DB/Redis、扫描或写维护。

收割：maintenance-tasks承载写入与生成契约；web-frontend/backend-pages承载页面和类型边界；import-pipeline及backend-observability交叉引用新增调用与缓存生命周期；使用文档、commands与路线记录用法、证据和限制。
