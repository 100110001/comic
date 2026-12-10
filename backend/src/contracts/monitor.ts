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
  superResolution: Monitor;
}

export type CacheAvailability =
  "enabled" | "paused" | "disabled" | "unavailable";
