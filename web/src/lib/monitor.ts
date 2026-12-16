import type { Dashboard } from "../../types";
export type { Category, Observation, HttpRecord, Total, RouteTiming, Dashboard } from "../../types";
export const categories = { all: "全部链路", api: "普通接口", image: "原图" };
export const cacheNames: Record<string, string> = {
  hit: "命中",
  miss: "未命中",
  unavailable: "不可用",
  unused: "未使用",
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
export function queryValue(name: string, allowed: string[], fallback: string) {
  const value = new URLSearchParams(location.search).get(name);
  return value && allowed.includes(value) ? value : fallback;
}
export function validDashboard(value: unknown): value is Dashboard {
  const d = value as Dashboard | null;
  return (
    !!d?.infrastructure?.library &&
    !!d.traffic?.totals?.api &&
    !!d.traffic.totals.image &&
    Array.isArray(d.traffic.records)
  );
}
