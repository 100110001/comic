import type { ReportPage, ReportQuery } from "./report.ts";
import type { WorkCommand, WorkspaceData, TransferJob } from "./workbench.ts";
import type { MaintenanceIdParams } from "./maintenance-input.ts";
import type { ApiResponse } from "../utils/response.ts";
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
} from "./catalog.ts";
import type { Dashboard } from "./monitor.ts";
import type {
  MaintenanceInput,
  MaintenanceJob,
  MaintenanceHeaders,
  MaintenanceSummary,
} from "./maintenance.ts";
import type {
  ComicListQuery,
  RandomComicsQuery,
  ProgressBody,
  FavoriteAuthorBody,
  IdParams,
  ChapterImagesQuery,
} from "./inputs.ts";

export interface Pagination {
  pageOffset: number;
  pageSize: number;
  total: number;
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
export interface DownloadEndpoint<Data, Params, Query> {
  params: Params;
  query: Query;
  body: never;
  data: Data;
  extra: never;
  response: Data | ApiResponse<null>;
}
export interface ApiEndpoints {
  "GET /api/admin/maintenance/backups/:id": DownloadEndpoint<
    Blob,
    MaintenanceIdParams,
    { stamp: string }
  > & { headers: MaintenanceHeaders };
  "POST /api/admin/maintenance/workspace": JsonEndpoint<
    WorkspaceData,
    never,
    never,
    WorkCommand
  > & { headers: Partial<MaintenanceHeaders> };
  "POST /api/admin/maintenance/uploads/:id/:index": JsonEndpoint<
    TransferJob,
    { id: string; index: string },
    never,
    Blob
  > & { headers: Partial<MaintenanceHeaders> };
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
  "POST /api/admin/maintenance/pick": JsonEndpoint<{
    session: string;
    rootId: string;
  } | null> & { headers: Partial<MaintenanceHeaders> };
  "POST /api/admin/maintenance/jobs": JsonEndpoint<
    MaintenanceJob,
    never,
    never,
    MaintenanceInput
  > & { headers: MaintenanceHeaders };
  "GET /api/admin/maintenance/jobs": JsonEndpoint<
    MaintenanceSummary[],
    never,
    { imports?: "1"; tools?: "1" }
  > & {
    headers: MaintenanceHeaders;
  };
  "GET /api/admin/maintenance/jobs/:id/report": JsonEndpoint<
    ReportPage,
    MaintenanceIdParams,
    ReportQuery
  > & { headers: MaintenanceHeaders };
  "GET /api/admin/maintenance/jobs/:id": JsonEndpoint<
    MaintenanceJob,
    MaintenanceIdParams
  > & { headers: MaintenanceHeaders };
}
