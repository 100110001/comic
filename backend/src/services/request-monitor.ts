import {
  encodedPath,
  requestPathLimit,
  type Middleware,
} from "../utils/http.ts";
import { summarizeRouteTimings } from "../utils/route-timing.ts";
import {
  createQueryObservation,
  finishQueryObservation,
  runWithQueryObservation,
} from "../utils/query-observation.ts";

export type RequestCategory = "api" | "image";
type CacheOutcome = "hit" | "miss" | "unavailable" | "unused";
interface RecordEntry {
  id: number;
  requestId: string;
  category: RequestCategory;
  method: string;
  path: string;
  pathTruncated: boolean;
  route: string;
  status: number;
  aborted: boolean;
  requestedAt: string;
  elapsedMs: number;
  bytes: number | null;
  cache: CacheOutcome;
  databaseConnection: {
    available: false;
    attempts: 0;
    failed: 0;
    pending: 0;
    elapsedMs: 0;
  };
  databaseQuery: ReturnType<typeof finishQueryObservation>;
}
const startedAt = new Date().toISOString();
const recordLimit = 500;
const records: RecordEntry[] = [];
let nextRecordIndex = 0;
let sequence = 0;
const totals = Object.fromEntries(
  (["api", "image"] as const).map((category) => [
    category,
    {
      requests: 0,
      failed: 0,
      notModified: 0,
      bytes: 0,
      unknownBytes: 0,
      elapsedMs: 0,
      hit: 0,
      miss: 0,
      unavailable: 0,
      unused: 0,
    },
  ]),
) as Record<
  RequestCategory,
  {
    requests: number;
    failed: number;
    notModified: number;
    bytes: number;
    unknownBytes: number;
    elapsedMs: number;
  } & Record<CacheOutcome, number>
>;

export const observeRequests: Middleware = async (c, next) => {
  const req = c.req;
  const res = c.env?.outgoing;
  if (!res) return next();
  const requestPath = encodedPath(c);
  if (
    /^\/api\/(?:admin(?:\/|$)|health$|ready$)/.test(requestPath) &&
    req.method === "GET"
  )
    return next();
  const category: RequestCategory | undefined = requestPath.startsWith(
    "/static/",
  )
    ? "image"
    : requestPath.startsWith("/api/")
      ? "api"
      : undefined;
  if (!category) return next();
  const queryObservation = createQueryObservation();
  const started = performance.now();
  const requestedAt = new Date().toISOString();
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    res.off("finish", finish);
    res.off("close", finish);
    const aborted = !res.writableFinished;
    const status = aborted ? 0 : res.statusCode;
    const length = res.getHeader("content-length");
    const bytes = aborted
      ? null
      : req.method === "HEAD" || status === 304 || status === 204
        ? 0
        : length !== undefined && Number.isFinite(Number(length))
          ? Number(length)
          : null;
    const candidate = c.get("cacheOutcome");
    const cache: CacheOutcome =
      candidate === "hit" || candidate === "miss" || candidate === "unavailable"
        ? candidate
        : "unused";
    const entry: RecordEntry = {
      id: ++sequence,
      requestId: c.get("requestId"),
      category,
      method: req.method,
      path: requestPath.slice(0, requestPathLimit),
      pathTruncated: requestPath.length > requestPathLimit,
      route:
        category === "image"
          ? "/static/*"
          : (c.get("requestRoute") ?? "未匹配路由"),
      status,
      aborted,
      requestedAt,
      elapsedMs: Math.round(performance.now() - started),
      bytes,
      cache,
      databaseConnection: {
        available: false,
        attempts: 0,
        failed: 0,
        pending: 0,
        elapsedMs: 0,
      },
      databaseQuery: finishQueryObservation(queryObservation),
    };
    // 循环覆盖最旧记录，避免每次请求都搬移整个数组。
    records[nextRecordIndex] = entry;
    nextRecordIndex = (nextRecordIndex + 1) % recordLimit;
    const total = totals[category];
    total.requests++;
    if (aborted || status >= 400) total.failed++;
    if (status === 304) total.notModified++;
    total.bytes += bytes ?? 0;
    if (bytes === null) total.unknownBytes++;
    total.elapsedMs += entry.elapsedMs;
    total[cache]++;
  };
  res.once("finish", finish);
  res.once("close", finish);
  return runWithQueryObservation(queryObservation, next);
};

export function requestSnapshot() {
  const retained = Array.from(
    { length: records.length },
    (_, index) =>
      records[(nextRecordIndex - 1 - index + records.length) % records.length],
  );
  return {
    startedAt,
    limit: recordLimit,
    total: sequence,
    totals,
    records: retained,
    routes: summarizeRouteTimings(retained),
  };
}
