// 此文件由 backend 的 npm run types:web 自动生成，请勿手动修改。

export type MaintenanceIdParams = { id: string };

export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

export type MaintenanceInput =
  | { operation: "preview-missing" | "preview-organize" }
  | { operation: "sync"; previewId: string; confirmed: true }
  | { operation: "fix-chapter-order"; confirmed: true };

export type MaintenanceJob = {
  [K in keyof MaintenanceResults]: MaintenanceJobBase & {
    operation: K;
    result: MaintenanceResults[K] | null;
  };
}[keyof MaintenanceResults];

export interface MaintenanceResults {
  "preview-missing": MissingPreviewResult;
  "preview-organize": OrganizePreviewResult;
  sync: SyncResult;
  "fix-chapter-order": ChapterOrderResult;
}

export interface MaintenanceHeaders {
  Authorization: `Bearer ${string}`;
}

export type MaintenanceSummary = MaintenanceJobBase & {
  operation: keyof MaintenanceResults;
};

export type MaintenanceJobBase = {
  id: string;
  status: "failed" | "running" | "finalizing" | "succeeded" | "interrupted";
  startedAt: string;
  completedAt: string | null;
  message: string | null;
  terminationPending: boolean;
  stage:
    | "validate"
    | "connect"
    | "lock"
    | "scan"
    | "missing-check"
    | "import"
    | "mark-missing"
    | "save"
    | "cache"
    | "close"
    | "repair"
    | "starting"
    | "main-cache"
    | null;
  mainCache: "paused" | "disabled" | "invalidated" | null;
};

export type SyncResult = {
  schemaVersion: 1;
  event: "comic_sync_result";
  runId: string;
  completedAt: string;
  status: "success" | "failed";
  stage:
    | "validate"
    | "connect"
    | "lock"
    | "scan"
    | "missing-check"
    | "import"
    | "mark-missing"
    | "save"
    | "cache"
    | "close";
  scannedComics: number | null;
  database: "not-started" | "partial-or-unknown" | "completed";
  cache: "unknown" | "not-started" | "cleared" | "skipped";
  durationMs: number;
  message: string | null;
  missingGuard: {
    missingCount: number;
    visibleBeforeImport: number;
    maxCount: 10;
    maxPercent: 20;
    blocked: boolean;
  } | null;
};

export type MissingPreviewResult = {
  scannedComics: number;
  candidates: { id: number; title: string; author: string | null }[];
  candidateCount: number;
  truncated: boolean;
  alreadyDeletedMissing: number;
  unknownRootSkipped: number;
  missingGuard: {
    missingCount: number;
    visibleBeforeImport: number;
    maxCount: 10;
    maxPercent: 20;
    blocked: boolean;
  };
  confirmation: string;
  readOnly: true;
};

export type OrganizePreviewResult = {
  directories: number;
  issues: number;
  totalItems: number;
  items: {
    action:
      | "error"
      | "move"
      | "remove-empty-directory"
      | "group-images"
      | "conflict"
      | "skip";
    source: string;
    target: string | null;
    count: number | null;
  }[];
  truncated: boolean;
  readOnly: true;
};

export type ChapterOrderResult = {
  chaptersFixed: number;
  comicsFixed: number;
  cache: "cleared" | "skipped";
  database: "completed";
};

export type ComicListQuery = {
  keyword?: string | undefined;
  random?: "0" | "1" | undefined;
  sort?: "title" | "recent" | undefined;
  pageOffset?: string | undefined;
  pageSize?: string | undefined;
  seed?: string | undefined;
};

export type RandomComicsQuery = { pageSize?: string | undefined };

export type ProgressBody = {
  chapterId: string | number;
  pageNumber: string | number;
  expectedRevision?: number | undefined;
};

export type FavoriteAuthorBody = { author: string };

export type ResolveImagesBody = {
  upscale: boolean;
  images: { id: number; version: string; priority?: number | undefined }[];
};

export type UpscaleJobsBody = { images: { id: number; version: string }[] };

export type UpscaleJobsQuery = { keys: string };

export type IdParams = { id: string };

export type JobKeyParams = { key: string };

export type ChapterImagesQuery = { dimensions?: string | undefined };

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
  "GET /": JsonEndpoint<{
    name: string;
    version: string;
  }>;
  "GET /api/health": JsonEndpoint<{
    status: "ok";
    version: string;
    minimumSupportedVersion: string;
  }>;
  "GET /api/ready": JsonEndpoint<{
    status: "ready";
  }>;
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
    {
      deletedComicIds: number[];
    }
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
  "DELETE /api/super-resolution/cache": JsonEndpoint<{
    cleared: true;
  }>;
  "POST /api/admin/maintenance/jobs": JsonEndpoint<
    MaintenanceJob,
    never,
    never,
    MaintenanceInput
  > & {
    headers: MaintenanceHeaders;
  };
  "GET /api/admin/maintenance/jobs": JsonEndpoint<MaintenanceSummary[]> & {
    headers: MaintenanceHeaders;
  };
  "GET /api/admin/maintenance/jobs/:id": JsonEndpoint<
    MaintenanceJob,
    MaintenanceIdParams
  > & {
    headers: MaintenanceHeaders;
  };
}

export interface FileEndpoints {
  "GET /api/super-resolution/files/:key": {
    params: JobKeyParams;
    query: {
      g?: string;
      v?: string;
    };
    body: never;
    response: Blob | ApiResponse<null>;
  };
}

// HTTP 出口统一驼峰字段。旧字段仅用于兼容已发布 Flutter，不另建一套模型。
export type Legacy<T, Names extends Record<string, keyof T>> = {
  [K in keyof Names]: T[Names[K]];
};

export interface ComicSummary {
  id: number;
  title: string;
  author: string | null;
  coverPath: string | null;
  coverUrl: string | null;
}

export interface ComicFields extends ComicSummary {
  createdAt: string | null;
  chapterCount: number;
  imageCount: number;
  favorited: boolean;
}

export type Comic = ComicFields &
  Legacy<
    ComicFields,
    {
      cover_path: "coverPath";
      created_at: "createdAt";
      chapter_count: "chapterCount";
      image_count: "imageCount";
    }
  >;

export interface ComicChapterFields {
  id: number;
  title: string;
  sortOrder: number;
}

export type ComicChapter = ComicChapterFields &
  Legacy<
    ComicChapterFields,
    {
      sort_order: "sortOrder";
    }
  >;

export interface ReadingPosition {
  chapterId: number;
  pageNumber: number;
}

export interface ComicDetail extends Comic {
  authorFavorited: boolean;
  progress: ReadingPosition | null;
  chapters: ComicChapter[];
}

export interface RecentComicFields extends ComicSummary, ReadingPosition {
  chapterTitle: string;
  updatedAt: string | null;
}

export type RecentComic = RecentComicFields &
  Legacy<
    RecentComicFields,
    {
      cover_path: "coverPath";
      chapter_id: "chapterId";
      chapter_title: "chapterTitle";
      page_number: "pageNumber";
      updated_at: "updatedAt";
    }
  >;

export interface FavoriteAuthorFields {
  author: string;
  comicCount: number;
  createdAt: string | null;
}

export type FavoriteAuthor = FavoriteAuthorFields &
  Legacy<
    FavoriteAuthorFields,
    {
      comic_count: "comicCount";
      created_at: "createdAt";
    }
  >;

export interface ChapterImage {
  id: number;
  filename: string;
  pageNumber: number;
  url: string;
  width: number | null;
  height: number | null;
}

export interface ComicIdentity {
  comicId: number;
}

export interface ProgressVersion extends ComicIdentity {
  revision: number;
}

export interface ProgressResult extends ProgressVersion, ReadingPosition {}

export type FavoriteResult<Identity> = Identity & {
  favorited: boolean;
};

export type ComicFavoriteResult = FavoriteResult<ComicIdentity>;

export type AuthorFavoriteResult = FavoriteResult<{
  author: string;
}>;

export interface UpscaleJob {
  key: string;
  imageId: number;
  status: "queued" | "running" | "ready" | "failed";
  url: string | null;
  error: string | null;
}

export interface PrefetchPolicy {
  lookahead: number;
  source: "nvidia" | "fallback";
  reason: string;
  utilization: number | null;
  memoryUsedMiB: number | null;
  memoryTotalMiB: number | null;
  processingMs: number | null;
}

export type Category = "api" | "image" | "upscale";

export interface Observation {
  elapsedMs: number;
  attempts: number;
  failed: number;
  pending: number;
}

export interface HttpRecord {
  id: number;
  requestId: string;
  category: Category;
  method: string;
  path: string;
  route: string;
  status: number;
  aborted: boolean;
  requestedAt: string;
  elapsedMs: number;
  bytes: number | null;
  cache: "hit" | "miss" | "unavailable" | "unused";
  databaseConnection: Observation;
  databaseQuery: Observation & {
    available: boolean;
  };
}

export interface Total {
  requests: number;
  failed: number;
  notModified: number;
  bytes: number;
  unknownBytes: number;
  elapsedMs: number;
  hit: number;
  miss: number;
  unavailable: number;
  unused: number;
}

export interface RouteTiming {
  category: Category;
  method: string;
  route: string;
  requests: number;
  failed: number;
  aborted: number;
  averageMs: number;
  p95Ms: number;
  maxMs: number;
}

export interface UpscaleRecord {
  id: number;
  imageId: number;
  filename: string;
  requestedAt: string;
  priority: number;
  status: UpscaleJob["status"] | "submitting";
  kind: "inference" | "cache" | "shared" | null;
  key: string | null;
  originalUrl: string | null;
  url: string | null;
  width: number | null;
  height: number | null;
  elapsedMs: number;
  error: string | null;
}

export interface Monitor {
  enabled: boolean;
  total: number;
  limit: number;
  queued: number;
  running: number;
  requests: UpscaleRecord[];
  prefetch: PrefetchPolicy;
}

export interface Dashboard {
  timestamp: string;
  infrastructure: {
    sampledAt: string;
    library: {
      status: "ready" | "unavailable";
      comics: number | null;
      chapters: number | null;
      images: number | null;
    };
    cache: {
      status: "ready" | "missing" | "unavailable";
      count: number | null;
      bytes: number | null;
      maxBytes: number;
    };
    redis: "ready" | "unavailable";
    redisCache: {
      chapter: CacheAvailability;
      api: CacheAvailability;
    };
  };
  traffic: {
    startedAt: string;
    limit: number;
    total: number;
    totals: Record<Category, Total>;
    records: HttpRecord[];
    routes: RouteTiming[];
  };
  superResolution: Monitor;
}

export type CacheAvailability =
  "enabled" | "paused" | "disabled" | "unavailable";
