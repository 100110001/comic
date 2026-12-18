# 项目文档导航

第一次运行项目，先看[快速开始](../Readme.md#快速开始)。日常开发可直接查[项目命令](commands.md)。
修改功能前先查下方的设计规范，当前行为和约束以规范为准。

## 按任务查找

| 要做的事 | 先看 | 相关资料 |
| --- | --- | --- |
| 查看后续规划、接着上次的任务做 | [Comic 发展路线图](Comic发展路线图.md) | [仓库工作约定](../AGENTS.md) · [版本与更新](../specs/versioning.convention.md) |
| 开发与提交 | [命令速查](commands.md) | [提交前检查](../Readme.md#检查与部署) · [版本检查](commands.md#改完代码后检查版本) |
| 同步失败或出现大量缺失 | [缺失预览与同步](commands.md#缺失预览与同步) | [同步结果与历史](commands.md#同步结果与历史) · [维护锁](commands.md#本地维护互斥) |
| 接入或修改 API | [接口清单](API接口清单.md) | [字段与响应标准](API字段与响应标准.md) · [输入约束](API字段与响应标准.md#输入约束) |
| 配置管理端、维护书库 | [后台维护使用说明](后台维护使用说明.md) | [Web 开发说明](../web/README.md) · [初始化与同步](../Readme.md#书库初始化与同步) |
| 升级数据库或演练恢复 | [数据库维护与恢复](数据库维护与恢复.md) | [隔离恢复](数据库维护与恢复.md#隔离恢复顺序) · [Redis 恢复](数据库维护与恢复.md#redis-恢复) |
| 更换盘符、漫画目录或挂载点 | [书库路径迁移](书库路径迁移.md) | [导入与缺失保护](../specs/import-pipeline.spec.md) |
| 复测首页、长章和导入 | [性能基线](性能基线.md) | [路线图](Comic发展路线图.md) |
| 排查异常、测量慢查询 | [本地日志与排错](本地日志与排错.md) | [慢查询定位](本地日志与排错.md#慢查询定位) · [原图传输](../specs/image-loading.convention.md#后端原图传输) |
| 发布客户端 | [版本与更新规范](../specs/versioning.convention.md) | [Android 签名](android-signing.md) · [变更记录](../CHANGELOG.md) |

## 按模块查设计规范

| 模块 | 规范 |
| --- | --- |
| 工程与协作 | [版本与更新](../specs/versioning.convention.md) · [项目目录与协作边界](../specs/project-layout.convention.md) · [仓库工作约定](../AGENTS.md) |
| Flutter 基础 | [应用框架](../specs/app-shell.spec.md) · [界面风格](../specs/ui-style.convention.md) · [数据层](../specs/data-layer.convention.md) · [设置](../specs/settings.spec.md) |
| 书库与阅读 | [漫画浏览](../specs/comics-browsing.spec.md) · [阅读器](../specs/reader.spec.md) · [连续阅读](../specs/reading-sequence.spec.md) · [历史与收藏](../specs/reading-history-and-favorites.spec.md) |
| 图像处理 | [图片加载](../specs/image-loading.convention.md) |
| 后端服务 | [接口契约](../specs/api-contracts.spec.md) · [导入流程](../specs/import-pipeline.spec.md) · [后端观测](../specs/backend-observability.spec.md) |
| Web 管理端 | [前端工程](../specs/web-frontend.spec.md) · [页面与交互](../specs/backend-pages.spec.md) · [维护任务](../specs/maintenance-tasks.spec.md) |
