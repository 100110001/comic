# 计划

U1：集中实际请求schema，公开契约覆盖全部27个API方法（以路由核对为准）；维护结果按operation区分，去掉Record unknown；统一字段出口DTO并保留旧客户端必须字段；布尔/数字/时间明确。生成器覆盖全部契约并检查漂移，前端复用。

U2：全接口参数/字段/状态/传输清单，现有七门禁与临时隔离验证；审查兼容、无any、维护IPC结果匹配、路由全覆盖；本地提交与收割。不新增测试文件，不连真实DB或扫描库。最低客户端版本不变，无数据迁移，无部署。

## Spec Impact

maintenance-tasks、web-frontend、comics-browsing、reading-history-and-favorites、data-layer、backend-observability及新api-contracts规范。记录历史字段兼容，不维护重复模型；需要破坏兼容的语义调整明确延期。

U1/U2已实现并通过适用检查，随本地提交“feat: 统一全接口契约与生成类型”。收割规范与操作手册，无远程操作。
