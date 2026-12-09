# 实施计划

## U1：轻量就绪探测

- 保留GET /api/health的200及data.status=ok；health和ready均禁止缓存。
- 新增GET /api/ready：SELECT 1成功返回标准envelope及data.status=ready；失败/1.5秒超时返回503、固定中文message及data=null，不泄露数据库错误。
- 独立services/readiness.ts保存共享在途Promise；超时返回false但不释放底层在途身份，直至真实查询settle才允许新探测。无需查询表或扫描目录，不引入Redis依赖。
- 查询失败不退出进程，停机期间沿用server入口503；初始化完成前尚未监听。
- 请求监控排除ready，已有接口目录加入就绪检查，复用既有页面。
- 临时隔离检查验证health在数据库故障时仍成功、ready成功/拒绝/同步抛错/超时、并发合并、晚到成功后重新探测、敏感错误不输出、监控不计探针。运行五项现有门禁。

## 规范影响

收割更新backend-observability.spec.md、backend-pages.spec.md、命令文档及路线，删除本次过程文件。保留旧客户端响应结构；无需客户端发版、版本级别无、最低版本不变，无迁移或客户端部署顺序要求。
