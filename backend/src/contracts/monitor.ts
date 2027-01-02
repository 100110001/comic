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

export type CacheAvailability =
  | "enabled"
  | "paused"
  | "disabled"
  | "unavailable";
