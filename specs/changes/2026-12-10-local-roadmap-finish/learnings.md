# 实施与复核记录

已完成真实隔离MySQL旧结构升级/全表备份恢复/锁释放，查询计划基线；真实隔离Redis断连、粘性旁路、RDB恢复及跨客户端失效；真实waifu2x合成小图共享及超时退出。所有临时服务已关闭，不读取业务数据。

并行只读审计确认：organize原异常直出、Knex默认logger可能输出连接stack、章节dimensions校验晚于DB。已修复并临时验证。目录整理/独立scan无锁为既有明示限制，按本地运行目标增加checkout共享锁，不引入DB依赖；已跨进程验证保守残留锁与正常释放。两份原测试设独立临时锁目录以隔离并行运行。

查询样本不足以支持改索引或分页，保留语义。迁移框架仍按具体结构变化触发，当前无新结构变更。用户确认只本地运行，Linux/systemd/远程部署不适用。

Web真实浏览器测试初次绝对路径编译错误、.dart_tool入口路径失败，改到运行后删除的test临时入口后停在加载；不把此项标通过，继续定位。没有保留新增测试文件。

补充成功：独立release Web程序经真实Chrome localStorage备份恢复通过，绕过本机Flutter browser test加载问题。实际Flutter controller/API→HTTP适配层→真实GPU/文件下载快速切窗与销毁后不轮询通过；不包括DB解析和指针UI，既有reader屏幕测试另行覆盖。首个样本未明确on模式导致未推理，修正样本后通过。临时入口均已删除。

当前server五场景重跑通过：正常慢请求/晚到503、初始化退出、清理失败、5秒清理上限、10秒任务上限。测试handler信号由自建进程内部发送，实际Windows控制台信号沿用已有已验证记录；非Windows部署按用户范围不适用。

补齐sync/preview-missing/clear-cache安全日志与有界flush，4个CLI失败注入通过（optional退出0）；初次验证误从根目录执行，未加载业务模块，改backend工作目录后通过。两文件移入顶部的import格式随后经Prettier修正。
