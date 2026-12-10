import type { Monitor, Dashboard } from "../../types";
export type {
  Category,
  Observation,
  HttpRecord,
  Total,
  RouteTiming,
  UpscaleRecord,
  Monitor,
  Dashboard,
} from "../../types";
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
