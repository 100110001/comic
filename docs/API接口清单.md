# API 接口清单

此文件由 backend 的 `npm run types:web` 生成，请勿手改。参数约束、错误、兼容规则见[API字段与响应标准](API字段与响应标准.md)。类型定义见[web/types.ts](../web/types.ts)。`never`表示没有业务参数或附加字段，不代表历史接口会拒绝所有额外输入。

| 方法与路径 | 路径参数 | 查询参数 | 请求体 | 成功 data | 成功顶层附加字段 |
| --- | --- | --- | --- | --- | --- |
| `GET /api/admin/maintenance/backups/:id` | MaintenanceIdParams | { stamp: string } | never | Blob | never |
| `POST /api/admin/maintenance/workspace` | never | never | WorkCommand | WorkspaceData | never |
| `POST /api/admin/maintenance/uploads/:id/:index` | { id: string; index: string } | never | Blob | TransferJob | never |
| `GET /` | never | never | never | { name: string; version: string } | never |
| `GET /api/health` | never | never | never | { status: "ok"; version: string; minimumSupportedVersion: string; } | never |
| `GET /api/ready` | never | never | never | { status: "ready" } | never |
| `GET /api/admin/dashboard` | never | never | never | Dashboard | never |
| `GET /api/comics` | never | ComicListQuery | never | Comic[] | Pagination |
| `GET /api/comics/random` | never | RandomComicsQuery | never | Comic[] | Omit<Pagination, "pageOffset"> |
| `GET /api/comics/:id` | IdParams | never | never | ComicDetail | never |
| `POST /api/comics/:id/open-directory` | IdParams | never | never | ComicIdentity | never |
| `GET /api/comics/:id/progress` | IdParams | never | never | ProgressVersion | never |
| `PUT /api/comics/:id/progress` | IdParams | never | ProgressBody | ProgressResult | never |
| `POST /api/comics/:id/favorite` | IdParams | never | never | ComicFavoriteResult | never |
| `DELETE /api/comics/:id/favorite` | IdParams | never | never | ComicFavoriteResult | never |
| `GET /api/chapters/:id/images` | IdParams | ChapterImagesQuery | never | ChapterImage[] | never |
| `GET /api/mine/recent` | never | never | never | RecentComic[] | { deletedComicIds: number[] } |
| `GET /api/mine/favorites` | never | never | never | Comic[] | never |
| `GET /api/favorite-authors` | never | never | never | FavoriteAuthor[] | never |
| `POST /api/favorite-authors` | never | never | FavoriteAuthorBody | AuthorFavoriteResult | never |
| `DELETE /api/favorite-authors` | never | never | FavoriteAuthorBody | AuthorFavoriteResult | never |
| `POST /api/admin/maintenance/pick` | never | never | never | { session: string; rootId: string; } \| null | never |
| `POST /api/admin/maintenance/jobs` | never | never | MaintenanceInput | MaintenanceJob | never |
| `GET /api/admin/maintenance/jobs` | never | { imports?: "1"; tools?: "1" } | never | MaintenanceSummary[] | never |
| `GET /api/admin/maintenance/jobs/:id/report` | MaintenanceIdParams | ReportQuery | never | ReportPage | never |
| `GET /api/admin/maintenance/jobs/:id` | MaintenanceIdParams | never | never | MaintenanceJob | never |

维护任务、报告和快照下载还需要 `MaintenanceHeaders`。快照下载成功直接返回二进制文件。创建任务成功为202，其余JSON成功为200。
