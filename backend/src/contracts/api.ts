import type { MaintenanceIdParams } from "../utils/maintenance-input";
import type { ApiResponse } from "../utils/response";
import type {
  Comic,
  ComicIdentity,
  ComicDetail,
  ChapterImage,
  RecentComic,
  FavoriteAuthor,
  ProgressVersion,
  ProgressResult,
  ComicFavoriteResult,
  AuthorFavoriteResult,
} from "./catalog";
import type { Dashboard, Monitor, UpscaleJob, PrefetchPolicy } from "./monitor";
import type {
  MaintenanceInput,
  MaintenanceJob,
  MaintenanceHeaders,
  MaintenanceSummary,
} from "./maintenance";
import type {
  ComicListQuery,
  RandomComicsQuery,
  ProgressBody,
  FavoriteAuthorBody,
  ResolveImagesBody,
  UpscaleJobsBody,
  UpscaleJobsQuery,
  IdParams,
  JobKeyParams,
  ChapterImagesQuery,
} from "./inputs";

export interface Pagination {
  pageOffset: number;
  pageSize: number;
  total: number;
}
export interface ResolvedImage {
  id: number;
  url: string;
  superResolution: UpscaleJob | null;
  error: string | null;
}
export interface JsonEndpoint<
  Data,
  Params = never,
  Query = never,
  Body = never,
  Extra = never,
> {
  params: Params;
  query: Query;
  body: Body;
  data: Data;
  extra: Extra;
  response:
    | (ApiResponse<Data> & ([Extra] extends [never] ? object : Extra))
    | ApiResponse<null>;
}
// 方法与路径共同标识接口；参数是原始HTTP输入，非schema转换后的内部值。
export interface ApiEndpoints {
  "GET /": JsonEndpoint<{ name: string; version: string }>;
  "GET /api/health": JsonEndpoint<{
    status: "ok";
    version: string;
    minimumSupportedVersion: string;
  }>;
  "GET /api/ready": JsonEndpoint<{ status: "ready" }>;
  "GET /api/admin/dashboard": JsonEndpoint<Dashboard>;
  "GET /api/comics": JsonEndpoint<
    Comic[],
    never,
    ComicListQuery,
    never,
    Pagination
  >;
  "GET /api/comics/random": JsonEndpoint<
    Comic[],
    never,
    RandomComicsQuery,
    never,
    Omit<Pagination, "pageOffset">
  >;
  "GET /api/comics/:id": JsonEndpoint<ComicDetail, IdParams>;
  "POST /api/comics/:id/open-directory": JsonEndpoint<ComicIdentity, IdParams>;
  "GET /api/comics/:id/progress": JsonEndpoint<ProgressVersion, IdParams>;
  "PUT /api/comics/:id/progress": JsonEndpoint<
    ProgressResult,
    IdParams,
    never,
    ProgressBody
  >;
  "POST /api/comics/:id/favorite": JsonEndpoint<ComicFavoriteResult, IdParams>;
  "DELETE /api/comics/:id/favorite": JsonEndpoint<
    ComicFavoriteResult,
    IdParams
  >;
  "GET /api/chapters/:id/images": JsonEndpoint<
    ChapterImage[],
    IdParams,
    ChapterImagesQuery
  >;
  "GET /api/mine/recent": JsonEndpoint<
    RecentComic[],
    never,
    never,
    never,
    { deletedComicIds: number[] }
  >;
  "GET /api/mine/favorites": JsonEndpoint<Comic[]>;
  "GET /api/favorite-authors": JsonEndpoint<FavoriteAuthor[]>;
  "POST /api/favorite-authors": JsonEndpoint<
    AuthorFavoriteResult,
    never,
    never,
    FavoriteAuthorBody
  >;
  "DELETE /api/favorite-authors": JsonEndpoint<
    AuthorFavoriteResult,
    never,
    never,
    FavoriteAuthorBody
  >;
  "POST /api/images/resolve": JsonEndpoint<
    ResolvedImage[],
    never,
    never,
    ResolveImagesBody
  >;
  "GET /api/super-resolution/policy": JsonEndpoint<PrefetchPolicy>;
  "POST /api/super-resolution/jobs": JsonEndpoint<
    UpscaleJob[],
    never,
    never,
    UpscaleJobsBody
  >;
  "GET /api/super-resolution/jobs": JsonEndpoint<
    UpscaleJob[],
    never,
    UpscaleJobsQuery
  >;
  "GET /api/super-resolution/monitor": JsonEndpoint<Monitor>;
  "DELETE /api/super-resolution/cache": JsonEndpoint<{ cleared: true }>;
  "POST /api/admin/maintenance/jobs": JsonEndpoint<
    MaintenanceJob,
    never,
    never,
    MaintenanceInput
  > & { headers: MaintenanceHeaders };
  "GET /api/admin/maintenance/jobs": JsonEndpoint<MaintenanceSummary[]> & {
    headers: MaintenanceHeaders;
  };
  "GET /api/admin/maintenance/jobs/:id": JsonEndpoint<
    MaintenanceJob,
    MaintenanceIdParams
  > & { headers: MaintenanceHeaders };
}
export interface FileEndpoints {
  "GET /api/super-resolution/files/:key": {
    params: JobKeyParams;
    query: { g?: string; v?: string };
    body: never;
    response: Blob | ApiResponse<null>;
  };
}
