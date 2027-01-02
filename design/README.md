# Comic 客户端交互原型

`design/` 是 Flutter 客户端的交互原型，使用 React、TypeScript 和 Vite。修改 Windows 或 Android 界面时，按[设计先行流程](../specs/development.convention.md#flutter-客户端设计先行)先在这里预览方案，用户确认后再更新规范并在 `app/` 实现。

逐页检查 Windows 和 Android 时，可按[交互对照清单](交互对照.md)操作。清单包含阅读器边界场景、预期结果和对应的 Flutter 源码入口。

## 本地预览

使用 Node.js 24 和 pnpm 10.24.0。首次运行或锁文件更新后安装依赖。

```powershell
pnpm install --frozen-lockfile
pnpm run dev --port 5174
```

打开 [本地预览](http://127.0.0.1:5174/)。如果端口被占用，以终端输出为准。
安装依赖使用 pnpm，执行脚本也可使用 npm。Windows x64 需要安装锁文件中的可选依赖 `@rolldown/binding-win32-x64-msvc`，请保留可选依赖。

| 预览       | 操作                                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows    | 窗口宽度至少 720 像素。阅读时右键打开面板，左右方向键翻页，空格前进，Page Up 和 Page Down 切章，Home 和 End 到本章首尾，Esc 退出阅读。                              |
| Android    | 将窗口缩到 720 像素以下，例如 390 × 844。Android 设备或 [指定 Android 布局](http://127.0.0.1:5174/?platform=android) 时横屏仍保留底栏。双击阅读画面后点右上角菜单。 |
| 连续阅读   | Android 支持跨章滚动和双指缩放，Windows 使用 Ctrl 加滚轮缩放。                                                                                                      |
| 收藏和进度 | 从详情页收藏，回到首页或书库后可取消并撤销。打开《海边的来信》可快速体验三话六页的短篇。                                                                            |

## 阅读器对照

- 从首页网格打开《海边的来信》，可验证三章之间的续读和回滚。通过搜索、收藏或首页“继续阅读”进入时，书末不会自动跳到下一本。
- Windows 在分页模式下先滚动指针所在的图片，到边界后继续滚轮才翻页。双页各有独立滚动区，奇数末页空出另一侧。方向键随翻页方向变化，空格始终向后读，Page Up 和 Page Down 只在本书内切换章节。
- Android 单击正文不翻页，双击切换控制层。分页模式横划翻页，连续模式在靠近末尾时追加下一章，读到整书末尾后继续上划可接续首页书单中的下一本。
- 连续阅读可缩放到 50%–300%。缩放时保持当前图片内的位置，放大后可横拖。切换章节和书籍保留比例，退出阅读器重新进入恢复 100%。
- 原型使用本地样图和模拟书单。断点保存在当前浏览器内，切换书籍或退出阅读器前会检查本机写入结果。

## 转场和弹层

- Windows 切换侧栏时，页面内容在 220 毫秒内淡入并上移 6 像素。Android 底栏直接切换页面，在“我的”里可横滑切换标签，各列表保留自己的滚动位置。
- 两端打开详情、作者作品、阅读器等页面时，当前页向左淡出，新页从右侧淡入。返回时方向相反，完整转场为 450 毫秒。系统启用减少动画或浏览器不支持页面过渡时，直接切换页面。
- Windows 筛选在右侧淡入，Android 筛选从底部滑入。桌面搜索历史和手机筛选都能向下拖动，超过半高或快速下甩时关闭。点击遮罩取消筛选，不应用草稿。
- 阅读面板从桌面右侧或手机底部滑入，切换设置和目录时内容轻移淡入，减少动画时直接显示。点击遮罩或按鼠标后退键先收起面板。Windows 在阅读器中按 Esc 直接退出阅读，Android 返回键优先关闭面板。
- 桌面鼠标悬停保留底色反馈。手机长按图标按钮查看提示，长按已截断的标题、作者或章节名可查看全文。

## 示例状态

默认预览正式版。需要核对开发构建的左上角水印和 Windows 标题栏留白时，在地址后加 `?debug`。

在预览地址末尾加上参数。已有平台参数时用 `&` 连接，例如 `?platform=android&state=conflict`。

| 参数                                             | 查看位置                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `?state=loading`、`?state=empty`、`?state=error` | 首页的加载、空书库和加载失败状态                                                                 |
| `?state=page-error`                              | 首页接近底部时模拟分页失败，保留原列表并通过提示中的“重试”继续加载                               |
| `?state=history-error`、`?state=search-error`    | 打开搜索历史或提交关键词后查看失败提示，重试后恢复                                               |
| `?state=detail-loading`、`?state=detail-error`   | 点击漫画，检查详情页的加载骨架或失败重试                                                         |
| `?state=missing`                                 | 详情页暂无章节                                                                                   |
| `?state=no-cover`                                | 列表和详情页的无封面占位                                                                         |
| `?state=image-loading`                           | 阅读器单图加载中的占位图标和提示文字                                                             |
| `?state=image-error`                             | 详情页章节缩略图和阅读器图片加载失败，点击阅读器中的重试按钮恢复                                 |
| `?state=chapter-error`、`?state=chapter-empty`   | 阅读器加载失败和空章，点击重试恢复阅读                                                           |
| `?state=next-error`                              | Android 连续阅读追加下一章失败，可在正文末尾重试                                                 |
| `?state=position-missing`                        | 从《海边的来信》点“继续阅读”，模拟原图失效。直接退出保留原断点，翻页或在阅读设置确认后保存新位置 |
| `?state=directory-error`                         | 阅读器目录获取失败，点击重试恢复原章信息                                                         |
| `?state=book-error`                              | 从首页网格打开漫画后，首次换书失败，重试仍切到同一本                                             |
| `?state=conflict`                                | 在详情页点右上角同步图标，可选择本机或服务器进度                                                 |
| `?state=sync`                                    | 阅读设置内的进度同步失败提示                                                                     |
| `?state=offline`                                 | 设置页测试连接失败                                                                               |
| `?state=update`、`?state=required`               | 启动时可跳过或必须安装的模拟更新                                                                 |

更新提示里的新版本号与更新说明均为演示内容。首页按列数分页，每批六行。搜索结果每批 30 本，打开阅读状态或更新范围筛选后直接显示全部匹配项。

书库、搜索历史和阅读进度按模拟服务器地址分组，存储在当前站点的 `design.books` 中。外观与阅读偏好保存在 `design.settings`。删除这两个本地存储项并刷新可恢复示例数据。服务器验证、同步、打开文件夹、托盘和安装更新只演示交互。原型不读取业务数据库，不请求漫画服务。

## 持续集成

PR 和 `main` 推送都会显示 `design-check`。改动 `design/`、`app/assets/fonts/`、`app/web/icons/`、根目录 `version.json` 或 CI 等共享文件时，检查会安装锁定依赖并执行以下命令。完整范围见[工程约定](../specs/project-layout.convention.md#主分支保护与-ci)。

```powershell
pnpm install --frozen-lockfile
pnpm run lint
pnpm run build
```

检查覆盖格式、静态分析、类型和生产构建。构建结果在 `dist/`，不随应用发布。界面和手势仍按[交互对照清单](交互对照.md)分别验收。

## 维护

- `src/pages` 组织页面，`src/components` 存放共用控件、书架卡片和阅读面板。
- `src/model` 存放示例数据、导航状态和阅读逻辑。修改布局时核对 `app/lib/screens`、`app/lib/widgets` 和 `app/lib/theme.dart`。
- `src/styles` 按场景分文件。字体、应用图标和当前版本直接从仓库的 Flutter 资源和 `version.json` 读取。
- 封面与示例页已从早期原型迁入 `src/assets`，多部作品共用示例图片。
- 图标使用 Flutter SDK 所带的 [Google Material Icons](https://fonts.google.com/icons)，按客户端源码中引用的图标裁剪字体，遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。字体许可随构建输出到 `licenses/`。
- 日常预览直接使用 `src/assets/MaterialIcons.otf` 和 `icons.json`。客户端更换图标或升级 SDK 后，在 Windows x64 下从 `design/` 运行 `node scripts/sync-icons.mjs "<Flutter SDK 目录>"` 重新生成这两个文件。组件里的 `name` 与 Flutter 的 `Icons` 成员名一致。
