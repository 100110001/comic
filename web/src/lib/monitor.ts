export type Category = "api" | "image" | "upscale";
export interface Observation {
  elapsedMs: number;
  attempts: number;
  failed: number;
  pending: number;
  available?: boolean;
}
export interface HttpRecord {
  id: number;
  requestId?: string;
  category: Category;
  method: string;
  path: string;
  route: string;
  status: number;
  aborted: boolean;
  requestedAt: string;
  elapsedMs: number;
  bytes: number | null;
  cache: string;
  databaseConnection?: Observation;
  databaseQuery?: Observation;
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
  status: string;
  kind?: string;
  key?: string;
  originalUrl?: string;
  url?: string;
  width?: number;
  height?: number;
  elapsedMs?: number;
  error?: string;
}
export interface Monitor {
  enabled: boolean;
  total: number;
  limit: number;
  queued: number;
  running: number;
  requests: UpscaleRecord[];
}
export interface Dashboard {
  timestamp: string;
  infrastructure: {
    sampledAt: string;
    library: {
      status: string;
      comics: number | null;
      chapters: number | null;
      images: number | null;
    };
    cache: { status: string; count: number | null; bytes: number | null; maxBytes: number };
    redis: string;
    redisCache?: { chapter: string; api: string };
  };
  traffic: {
    startedAt: string;
    limit: number;
    total: number;
    totals: Record<Category, Total>;
    records: HttpRecord[];
    routes?: RouteTiming[];
  };
  superResolution: Monitor;
}
export const categories = { all: "全部链路", api: "普通接口", image: "原图", upscale: "超分 HTTP" };
export const cacheNames: Record<string, string> = {
  hit: "命中",
  miss: "未命中",
  unavailable: "不可用",
  unused: "未使用",
};
export const statusNames: Record<string, string> = {
  submitting: "提交中",
  queued: "排队中",
  running: "处理中",
  ready: "已完成",
  failed: "失败",
};
export const kindNames: Record<string, string> = {
  cache: "缓存命中",
  shared: "共享任务",
  inference: "新推理",
};
export const num = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("zh-CN"));
export const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : "—");
export const ms = (n: number | null | undefined) =>
  n == null ? "—" : n >= 1000 ? `${(n / 1000).toFixed(2)} 秒` : `${Math.round(n)} ms`;
export const clock = (s: string | number) =>
  new Date(s).toLocaleTimeString("zh-CN", { hour12: false });
export const bytes = (n: number | null | undefined) =>
  n == null
    ? "未采集"
    : n >= 1e9
      ? `${(n / 1e9).toFixed(2)} GB`
      : n >= 1e6
        ? `${(n / 1e6).toFixed(1)} MB`
        : n >= 1e3
          ? `${(n / 1e3).toFixed(1)} KB`
          : `${n} B`;
export function summary(sr: Monitor) {
  const ended = sr.requests.filter((r) => r.status === "ready" || r.status === "failed");
  const known = sr.requests.filter((r) => ["cache", "shared", "inference"].includes(r.kind ?? ""));
  return {
    ended,
    known,
    hits: known.filter((r) => r.kind === "cache").length,
    shared: known.filter((r) => r.kind === "shared").length,
    success: ended.filter((r) => r.status === "ready").length,
  };
}
export function queryValue(name: string, allowed: string[], fallback: string) {
  const value = new URLSearchParams(location.search).get(name);
  return value && allowed.includes(value) ? value : fallback;
}
export function validDashboard(value: unknown): value is Dashboard {
  const d = value as Dashboard | null;
  return (
    !!d?.infrastructure?.library &&
    !!d.traffic?.totals &&
    Array.isArray(d.traffic.records) &&
    Array.isArray(d.superResolution?.requests)
  );
}
export function validMonitor(value: unknown): value is Monitor {
  return Array.isArray((value as Monitor | null)?.requests);
}
