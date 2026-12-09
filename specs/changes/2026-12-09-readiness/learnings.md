# 发现与评审记录

- Flutter testConnection严格验证/api/health标准响应与status=ok，不能改成依赖就绪检查。
- dashboard查询全库统计并检查磁盘，不适合作为轻量就绪探测；借用其“超时保留在途任务”原则，不调用dashboard采样。
- 就绪仅证明数据库可执行轻量查询，不证明表结构、漫画文件、GPU或所有业务能力正常；不是重启指令。
- 研究确认Knex Raw是thenable，重复await可重复执行；当前实现通过原生Promise同化一次再共享，避免共享Raw对象。
- 隔离验证通过并发共享、1.5秒超时、底层挂起时不增加SQL、迟到拒绝与恢复、同步抛错；真实临时HTTP验证成功/失败envelope、no-store、health不查询故障数据库、探针不计业务请求。
- 虚拟机跨上下文Promise在Express测试中产生thenable提示，属于隔离装载方式；生产模块在同一Node上下文运行。
- 合并前现有后端41项测试、lint、Flutter格式74文件无变化与分析通过；不新增测试文件，不连接真实数据库。
