// 此文件由 backend 的 npm run types:web 自动生成，请勿手动修改。

export type Category = "api" | "image";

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
  pathTruncated: boolean;
  route: string;
  status: number;
  aborted: boolean;
  requestedAt: string;
  elapsedMs: number;
  bytes: number | null;
  cache: "hit" | "miss" | "unavailable" | "unused";
  databaseConnection: Observation & { available: false };
  databaseQuery: Observation & { available: boolean };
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
    storage: { engine: "sqlite"; readOnly: boolean };
    cache: {
      engine: "keyv";
      entries: number;
      limit: number;
      maxEntryBytes: number;
      lastClear: {
        at: string;
        status: "cleared" | "disabled" | "failed";
      } | null;
      chapter: CacheAvailability;
      api: CacheAvailability;
    };
    // 兼容旧版看板，仅表明未使用外部缓存服务。
    redis: "unavailable";
    redisCache: { chapter: CacheAvailability; api: CacheAvailability };
  };
  traffic: {
    startedAt: string;
    limit: number;
    total: number;
    totals: Record<Category, Total>;
    records: HttpRecord[];
    routes: RouteTiming[];
  };
}

export type CacheAvailability = "enabled" | "paused" | "disabled" | "unavailable";

export type Legacy<T, Names extends Record<string, keyof T>> = {
  /** @deprecated 新调用方使用对应驼峰字段。 */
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
  latestChapterAt: string | null;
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
  imageCount: number;
  previewUrl: string | null;
}

export type ComicChapter = ComicChapterFields &
  Legacy<ComicChapterFields, { sort_order: "sortOrder" }>;

export interface ReadingPosition {
  imageId: number | null;
  chapterId: number;
  pageNumber: number;
}

export interface ComicDetail extends Comic {
  authorFavorited: boolean;
  progress: (ReadingPosition & { revision: number }) | null;
  chapters: ComicChapter[];
}

export interface RecentComicFields extends ComicSummary, ReadingPosition {
  chapterCount: number | null;
  imageCount: number | null;
  revision: number;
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
  Legacy<FavoriteAuthorFields, { comic_count: "comicCount"; created_at: "createdAt" }>;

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
  position: ReadingPosition | null;
  revision: number;
}

export interface ProgressResult extends ComicIdentity, ReadingPosition {
  requestedPageNumber: number;
  revision: number;
}

export type FavoriteResult<Identity> = Identity & { favorited: boolean };

export type ComicFavoriteResult = FavoriteResult<ComicIdentity>;

export type AuthorFavoriteResult = FavoriteResult<{ author: string }>;

export interface Pagination {
  pageOffset: number;
  pageSize: number;
  total: number;
}

export interface JsonEndpoint<Data, Params = never, Query = never, Body = never, Extra = never> {
  params: Params;
  query: Query;
  body: Body;
  data: Data;
  extra: Extra;
  response: (ApiResponse<Data> & ([Extra] extends [never] ? object : Extra)) | ApiResponse<null>;
}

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
  "GET /api/comics": JsonEndpoint<Comic[], never, ComicListQuery, never, Pagination>;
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
  "PUT /api/comics/:id/progress": JsonEndpoint<ProgressResult, IdParams, never, ProgressBody>;
  "POST /api/comics/:id/favorite": JsonEndpoint<ComicFavoriteResult, IdParams>;
  "DELETE /api/comics/:id/favorite": JsonEndpoint<ComicFavoriteResult, IdParams>;
  "GET /api/chapters/:id/images": JsonEndpoint<ChapterImage[], IdParams, ChapterImagesQuery>;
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
  "GET /api/admin/maintenance/jobs/:id": JsonEndpoint<MaintenanceJob, MaintenanceIdParams> & {
    headers: MaintenanceHeaders;
  };
}

export type DatabaseInput = {
  operation: "database";
  command:
    | { action: "list"; page: number }
    | { action: "check" }
    | { action: "backup"; confirmed: true }
    | { action: "verify"; target: { id: string; stamp: string } }
    | { action: "delete"; targets: { id: string; stamp: string }[]; confirmed: true };
};

export type DatabaseResult = {
  sqlite: string;
  bytes: number;
  readOnly: boolean;
  schema: number;
  total: number;
  page: number;
  files: { id: string; stamp: string; bytes: number; createdAt: string }[];
  message: string;
  ok: boolean;
  action: "backup" | "check" | "delete" | "list" | "verify";
};

export type Review = {
  scope: { kind: "rename"; id: number } | { kind: "order"; ids: number[] };
  stamp: string | null;
  note: string;
  items: { id: number; ok: boolean; message: string }[];
  cache: "cleared" | "skipped" | null;
};

export type RepairScope = { kind: "rename"; id: number } | { kind: "order"; ids: number[] };

export interface ReportPage {
  rows: ReportRow[];
  total: number;
  books: number;
  groups: { kind: string; count: number }[];
  matches: number;
  page: number;
  pages: number;
}

export interface ReportRow {
  book: string;
  kind: string;
  file: string;
  advice: string;
  before: string | null;
  after: string | null;
  comicId: number | null;
}

export type ReportQuery = {
  q?: string | undefined;
  book?: string | undefined;
  kind?: string | undefined;
  page?: string | undefined;
};

export type ImportPreview = {
  trail: string[];
  mode: "batch" | "book" | "browse";
  offset: number;
  label: string;
  total: number;
  folders: { id: string; name: string }[];
  items: {
    id: string;
    stamp: string;
    name: string;
    title: string;
    author: string | null;
    status: "append" | "blocked" | "index" | "new" | "restore" | "same";
    chapters: number;
    images: number;
    bytes: number;
    added: number;
    chapterNames: string[];
    copyBytes: number;
    normalize: boolean;
    reason: string;
  }[];
};

export type SelectedImport = {
  trail: string[];
  mode: "batch" | "book" | "browse";
  offset: number;
  items: { name: string; ok: boolean; copied: number; reason: string }[];
};

export type ImportLocation = { trail: string[]; mode: "batch" | "book" | "browse"; offset: number };

export type MaintenanceIdParams = { id: string };

export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

export type MaintenanceInput =
  | { operation: "import-selected"; previewId: string; selected: string[]; confirmed: true }
  | {
      operation: "database";
      command:
        | { action: "list"; page: number }
        | { action: "check" }
        | { action: "backup"; confirmed: true }
        | { action: "verify"; target: { id: string; stamp: string } }
        | { action: "delete"; targets: { id: string; stamp: string }[]; confirmed: true };
    }
  | {
      operation: "review";
      scope: { kind: "rename"; id: number } | { kind: "order"; ids: number[] };
    }
  | { operation: "apply-review"; confirmed: true; previewId: string }
  | { operation: "clear-cache"; confirmed: true }
  | { operation: "library-health" | "preview-missing" | "preview-organize" }
  | { operation: "sync"; previewId: string; confirmed: true }
  | { operation: "fix-chapter-order"; confirmed: true }
  | {
      trail: string[];
      mode: "batch" | "book" | "browse";
      offset: number;
      operation: "preview-import";
    };

export type MaintenanceJob = {
  [K in keyof MaintenanceResults]: MaintenanceJobBase & {
    operation: K;
    result: MaintenanceResults[K] | null;
  };
}[keyof MaintenanceResults];

export interface MaintenanceResults {
  "clear-cache": { cache: "cleared" };
  database: DatabaseResult;
  review: Review;
  "apply-review": Review;
  "preview-import": ImportPreview;
  "import-selected": SelectedImport;
  "library-health": HealthResult;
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

export type HealthResult = {
  readOnly: true;
  images: number;
  total: number;
  truncated: boolean;
  groups: { kind: string; count: number }[];
  items: { kind: string; file: string; advice: string }[];
};

export type MaintenanceJobBase = {
  counts: { succeeded: number; failed: number } | null;
  progress: { current: number; total: number; bytes: number; totalBytes: number } | null;
  id: string;
  status: "failed" | "finalizing" | "interrupted" | "running" | "succeeded";
  startedAt: string;
  completedAt: string | null;
  message: string | null;
  terminationPending: boolean;
  stage:
    | "cache"
    | "close"
    | "connect"
    | "copy"
    | "import"
    | "lock"
    | "main-cache"
    | "mark-missing"
    | "missing-check"
    | "repair"
    | "save"
    | "scan"
    | "starting"
    | "validate"
    | "verify"
    | null;
  mainCache: "disabled" | "invalidated" | "paused" | null;
};

export type SyncResult = {
  schemaVersion: 1;
  event: "comic_sync_result";
  runId: string;
  completedAt: string;
  status: "failed" | "success";
  stage:
    | "cache"
    | "close"
    | "connect"
    | "import"
    | "lock"
    | "mark-missing"
    | "missing-check"
    | "save"
    | "scan"
    | "validate";
  scannedComics: number | null;
  database: "completed" | "not-started" | "partial-or-unknown";
  cache: "cleared" | "not-started" | "skipped" | "unknown";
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
  fingerprint: string | null;
  unchanged: number | null;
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
    action: "conflict" | "error" | "group-images" | "move" | "remove-empty-directory" | "skip";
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
  author?: string | undefined;
  sort?: "recent" | "title" | "updated" | undefined;
  pageOffset?: string | undefined;
  pageSize?: string | undefined;
  seed?: string | undefined;
};

export type RandomComicsQuery = { pageSize?: string | undefined };

export type ProgressBody = {
  imageId?: number | undefined;
  expectedRevision?: number | undefined;
  chapterId: string | number;
  pageNumber: string | number;
};

export type FavoriteAuthorBody = { author: string };

export type IdParams = { id: string };

export type ChapterImagesQuery = { dimensions?: string | undefined };

export type UploadPlan = {
  name: string;
  move: boolean;
  chapters: {
    name: string;
    files: { name: string; bytes: number; sha: string }[];
    replace: string | null;
  }[];
};

export type WorkCommand =
  | { action: "manifest"; id: string }
  | { action: "state" }
  | { action: "inspect"; name: string; marker?: string | undefined }
  | {
      action: "enqueue";
      plan: {
        name: string;
        move: boolean;
        chapters: {
          name: string;
          files: { name: string; bytes: number; sha: string }[];
          replace: string | null;
        }[];
      };
      confirmed: true;
    }
  | { action: "control"; id: string; command: "cancel" | "continue" | "down" | "pause" | "up" }
  | { action: "backup"; id: string; index?: number | undefined }
  | { action: "delete"; ids: string[]; confirmed: true }
  | { action: "restore"; id: string; replace: string; confirmed: true };

export interface TransferJob {
  id: string;
  name: string;
  signature: string;
  move: boolean;
  status: "upload" | "waiting" | "running" | "paused" | "failed" | "completed" | "cancelled";
  message: string;
  createdAt: string;
  count: number;
  received: number;
  bytes: number;
  uploaded: number;
  verified: number;
  chapter: string;
  filename: string;
  current: number;
  pages: number;
  chapters: number;
  chapterIndex: number;
}

export interface ChapterBackup {
  id: string;
  name: string;
  chapter: string;
  createdAt: string;
  count: number;
  bytes: number;
}

export interface DiskChapter {
  name: string;
  stamp: string;
  files: UploadPlan["chapters"][number]["files"];
}

export interface WorkspaceData {
  plan: UploadPlan | null;
  jobs: TransferJob[] | null;
  backups: ChapterBackup[] | null;
  disk: DiskChapter[] | null;
  job: TransferJob | null;
  image: string | null;
  halted: boolean | null;
}
