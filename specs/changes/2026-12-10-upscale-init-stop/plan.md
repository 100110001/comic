# 计划

stop等待已有initialized，不主动调用初始化。initialize创建新promise前拒绝stopping；clear在入口及初始化后复查stopping。已进入清理/文件锁仍沿用现有收尾。验证阻塞初始化、迟到清理保留文件/代际、停止后clear/file不初始化、初始化失败不误报成功；回归清理、停机、容量及引擎检查，七门禁。无新测试文件。

## Spec Impact

super-resolution、图片资源释放调查、路线5.2。兼容后端修复，无客户端发版、最低版本变更或迁移；server现有总期限继续兜底，不增加独立超时。master本地提交不推送。

状态：完成，3组新增/17组回归和七门禁通过。
