# API 接口清单

此文件由 backend 的 `npm run types:web` 生成，请勿手改。参数约束、错误、兼容规则见[API字段与响应标准](API字段与响应标准.md)。类型定义见[web/types.ts](../web/types.ts)。`never`表示没有业务参数或附加字段，不代表历史接口会拒绝所有额外输入。

| 方法与路径 | 路径参数 | 查询参数 | 请求体 | 成功 data | 成功顶层附加字段 |
| --- | --- | --- | --- | --- | --- |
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
| `POST /api/images/resolve` | never | never | ResolveImagesBody | ResolvedImage[] | never |
| `GET /api/super-resolution/policy` | never | never | never | PrefetchPolicy | never |
| `POST /api/super-resolution/jobs` | never | never | UpscaleJobsBody | UpscaleJob[] | never |
| `GET /api/super-resolution/jobs` | never | UpscaleJobsQuery | never | UpscaleJob[] | never |
| `GET /api/super-resolution/monitor` | never | never | never | Monitor | never |
| `DELETE /api/super-resolution/cache` | never | never | never | { cleared: true } | never |
| `POST /api/admin/maintenance/jobs` | never | never | MaintenanceInput | MaintenanceJob | never |
| `GET /api/admin/maintenance/jobs` | never | never | never | MaintenanceSummary[] | never |
| `GET /api/admin/maintenance/jobs/:id` | MaintenanceIdParams | never | never | MaintenanceJob | never |

维护三个接口还需要 `MaintenanceHeaders`。创建任务成功为202，其余JSON成功为200。

## 文件接口

- `GET /api/super-resolution/files/:key`：路径参数JobKeyParams，查询参数g为缓存代际、v兼容旧调用，均可选且不作业务校验；成功为WebP文件，失败未发头时为JSON，已发头后可断流；支持HEAD、206和304。
