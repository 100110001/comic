import type { Dashboard, HttpRecord } from "../../types";
export type { Category, Observation, HttpRecord, Total, RouteTiming, Dashboard } from "../../types";
export const categories = { all: "全部链路", api: "普通接口", image: "原图" };
type RequestPath = { path: string; pathTruncated?: boolean };

export function readablePath({ path, pathTruncated }: RequestPath) {
  // 旧快照没有截断标记，仅在达到上限且末尾解码失败时回退。
  const mayBeCut = pathTruncated ?? path.length === 512;
  for (let trim = 0; trim <= (mayBeCut ? 11 : 0); trim++) {
    try {
      const text = decodeURIComponent(path.slice(0, path.length - trim).replace(/%2f/gi, "%252F"));
      return (
        text.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, encodeURIComponent) +
        (pathTruncated || trim ? "…" : "")
      );
    } catch {
      // 一个 UTF-8 字符编码后最多 12 个位置，不丢弃更早的异常内容。
    }
  }
  return path + (pathTruncated ? "…" : "");
}

export function matchesRequest(
  record: RequestPath & { method: string; requestId?: string },
  search: string,
  displayPath = readablePath(record),
) {
  const term = search.trim().toLowerCase();
  return (
    !term ||
    [record.path, record.method, record.requestId ?? "", displayPath].some((value) =>
      value.toLowerCase().includes(term),
    )
  );
}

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

export function requestPage<T>(records: T[], requested: number) {
  const size = 20;
  const pages = Math.max(1, Math.ceil(records.length / size));
  const page = Math.min(pages, Math.max(1, requested));
  const start = (page - 1) * size;
  return { page, pages, rows: records.slice(start, start + size) };
}

export function requestLink(record: Pick<HttpRecord, "category"> & { requestId?: string }) {
  const query = new URLSearchParams({ category: record.category, status: "failed" });
  if (record.requestId) query.set("requestId", record.requestId);
  return `/requests?${query}#records`;
}
