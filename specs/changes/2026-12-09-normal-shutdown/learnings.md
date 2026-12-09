# 调查与评审

- nodemon 3.1.14 的 monitor/run.js 在 Windows 默认 SIGUSR2 分支使用 taskkill /T /F；仅修改信号监听不能保证重启时优雅收尾。
- Node 文档区分终端 Ctrl+C 与 Windows process.kill：后者的 SIGINT/SIGTERM 是无条件终止，不能用于证明钩子执行。
- 只等待 childDone 不足：完整 drain 还包含输出校验、原子发布与临时文件删除。
- 需在提交异步恢复点与队列调度检查 stopping；截止使旧代际失效，防止晚到发布。
- 代码评审发现 rename/prune 期间截止可被晚到 ready 覆盖；补充两个 await 后的代际检查。已交给操作系统的原子 rename 可能完成，不能声称截止后绝无文件出现；保证不再发起新发布，旧任务不恢复为 ready。
- HTTP 隔离检查通过：慢请求完成、同连接晚到请求503且不进入业务、重复信号只收尾一次、初始化中退出不再监听、清理拒绝退出1、清理挂起约5秒退出、活动工作超时约10秒退出。
- 超分隔离检查使用临时图片和真实受控 Node 子进程：活动发布、队列取消、缓存保留、forceStop终止自己子进程及删除临时文件、晚到提交拒绝均通过；不启动 GPU 引擎。
- Windows PTY 写入 Ctrl+C 未触发事件，终端交付不标为实测通过；核对命令行后仅结束本次隔离子进程。Windows nodemon默认强杀为源码核查结论；非Windows平台本机不可实测。
- 五项门禁通过：后端41项、Flutter164项、格式74文件无变化、分析无问题及lint通过。
