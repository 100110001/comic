import type { MaintenanceSummary } from "../../types";

export function displayStatus(job: MaintenanceSummary) {
  if (job.status === "running" && job.stage === "starting") return "waiting";
  if (job.status === "failed" && job.counts && job.counts.succeeded > 0 && job.counts.failed > 0)
    return "partial";
  return job.status;
}

export function duration(job: MaintenanceSummary, now: number) {
  const ms = (job.completedAt ? Date.parse(job.completedAt) : now) - Date.parse(job.startedAt);
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return Math.round(ms) + " 毫秒";
  if (ms < 60000) return (ms / 1000).toFixed(1) + " 秒";
  return Math.floor(ms / 60000) + " 分 " + Math.floor((ms / 1000) % 60) + " 秒";
}
