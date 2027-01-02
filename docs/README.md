# 项目文档导航

第一次运行项目，先看[快速开始](../Readme.md#快速开始)。查找文件可看[项目目录树](../Readme.md#项目结构)，日常开发可直接查[项目命令](commands.md)。
修改功能前先查下方的设计规范，当前行为和约束以规范为准。

## 按任务查找

| 要做的事 | 先看 | 相关资料 |
| --- | --- | --- |
| 开发与提交 | [命令速查](commands.md) | [提交前检查](../Readme.md#检查与部署) · [版本检查](commands.md#改完代码后检查版本) |
| 设计 Flutter 客户端界面 | [设计先行流程](../specs/development.convention.md#flutter-客户端设计先行) | [启动原型](../design/README.md#本地预览) · [Windows 和 Android 交互对照](../design/交互对照.md) · [界面验收](../specs/ui-style.convention.md#flutter-原型与客户端验收) |
| PR 无法合并 | [合并前检查](commands.md#合并前检查) | [主分支保护](../AGENTS.md#主分支保护) · [GitHub 规则集](https://github.com/100110001/Comic/rules/31040058) |
| 使用项目技能 | [开发与发布入口](commands.md#项目技能与聊天命令) | [开发与规范维护](../specs/development.convention.md) · [版本与更新](../specs/versioning.convention.md) |
| 同步失败或出现大量缺失 | [缺失预览与同步](commands.md#缺失预览与同步) | [同步结果与历史](commands.md#同步结果与历史) · [维护锁](commands.md#本地维护互斥) |
| 接入或修改 API | [接口清单](API接口清单.md) | [字段与响应标准](API字段与响应标准.md) · [输入约束](API字段与响应标准.md#输入约束) |
| 配置管理端、维护书库 | [后台维护使用说明](后台维护使用说明.md) | [Web 开发说明](../web/README.md) · [初始化与同步](../Readme.md#书库初始化与同步) |
| 跟进后台重构和命令精简 | [分阶段实施计划](changes/plans/管理后台重构与命令精简.md) | [管理端规范](../specs/web-frontend.spec.md) · [维护任务](../specs/maintenance-tasks.spec.md) |
| 从 `comic.sql` 迁移、备份或恢复 SQLite | [离线导入与备份](commands.md#离线导入与备份) | [数据库维护与恢复](数据库维护与恢复.md) |
| 更换盘符、漫画目录或挂载点 | [书库路径迁移](书库路径迁移.md) | [导入与缺失保护](../specs/import-pipeline.spec.md) |
| 复测首页、长章和导入 | [性能基线](性能基线.md) | [路线图](Comic发展路线图.md) |
| 排查异常、测量慢查询 | [本地日志与排错](本地日志与排错.md) | [慢查询定位](本地日志与排错.md#慢查询定位) · [原图传输](../specs/image-loading.convention.md#后端原图传输) |
| 发布客户端 | [版本与更新规范](../specs/versioning.convention.md) | [Android 签名](android-signing.md) · [变更记录](../CHANGELOG.md) |
| 回看 2.1.0 的实现与回归场景 | [Comic 发展路线图](Comic发展路线图.md) | [验收边界](Comic发展路线图.md#升级和验收边界) · [变更记录](../CHANGELOG.md) |

## 按模块查设计规范

| 模块 | 规范 |
| --- | --- |
| 工程与协作 | [开发与规范维护](../specs/development.convention.md) · [版本与更新](../specs/versioning.convention.md) · [项目目录与协作边界](../specs/project-layout.convention.md) · [仓库工作约定](../AGENTS.md) |
| Flutter 基础 | [应用框架](../specs/app-shell.spec.md) · [界面风格](../specs/ui-style.convention.md) · [数据层](../specs/data-layer.convention.md) · [设置](../specs/settings.spec.md) |
| 书库与阅读 | [漫画浏览](../specs/comics-browsing.spec.md) · [阅读器](../specs/reader.spec.md) · [连续阅读](../specs/reading-sequence.spec.md) · [历史与收藏](../specs/reading-history-and-favorites.spec.md) |
| 图像处理 | [图片加载](../specs/image-loading.convention.md) |
| 后端服务 | [接口契约](../specs/api-contracts.spec.md) · [本机书库存储](../specs/backend-storage.convention.md) · [导入流程](../specs/import-pipeline.spec.md) · [后端观测](../specs/backend-observability.spec.md) |
| Web 管理端 | [前端工程](../specs/web-frontend.spec.md) · [页面与交互](../specs/backend-pages.spec.md) · [维护任务](../specs/maintenance-tasks.spec.md) |
