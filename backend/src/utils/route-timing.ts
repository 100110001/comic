import type { Category } from "../contracts/monitor.ts";
interface TimingRecord {
  category: Category;
  method: string;
  route: string;
  elapsedMs: number;
  status: number;
  aborted: boolean;
}

/** 只汇总调用方传入的有界明细，不维护进程生命周期内无限增长的分组。 */
export function summarizeRouteTimings(records: readonly TimingRecord[]) {
  const groups = new Map<
    string,
    {
      category: Category;
      method: string;
      route: string;
      failed: number;
      aborted: number;
      times: number[];
    }
  >();
  for (const record of records) {
    const { category, method, route } = record;
    const key = JSON.stringify([category, method, route]);
    let group = groups.get(key);
    if (!group) {
      group = { category, method, route, failed: 0, aborted: 0, times: [] };
      groups.set(key, group);
    }
    group.times.push(record.elapsedMs);
    if (record.aborted || record.status >= 400) group.failed++;
    if (record.aborted) group.aborted++;
  }
  return [...groups.values()]
    .map(({ times, ...group }) => {
      times.sort((a, b) => a - b);
      return {
        ...group,
        requests: times.length,
        averageMs:
          Math.round(
            (times.reduce((sum, value) => sum + value, 0) / times.length) * 10,
          ) / 10,
        p95Ms: times[Math.ceil(times.length * 0.95) - 1],
        maxMs: times[times.length - 1],
      };
    })
    .sort(
      (a, b) =>
        b.p95Ms - a.p95Ms ||
        b.maxMs - a.maxMs ||
        a.route.localeCompare(b.route) ||
        a.method.localeCompare(b.method) ||
        a.category.localeCompare(b.category),
    );
}
