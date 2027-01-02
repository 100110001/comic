import { apiFetch } from "@/lib/api-fetch";
import type {
  ApiEndpoints,
  MaintenanceInput,
  MaintenanceJob as Job,
  MaintenanceSummary,
} from "../../types";

type PickResult = ApiEndpoints["POST /api/admin/maintenance/pick"]["data"];
export class MaintenanceUnauthorized extends Error {}

export async function pickDirectory(token: string, signal: AbortSignal): Promise<PickResult> {
  const response = await apiFetch("/api/admin/maintenance/pick", {
    method: "POST",
    cache: "no-store",
    signal,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (response.status === 404)
    throw new Error("后端尚未提供目录选择功能，请重启更新后的后端服务。");
  if (response.status === 401) throw new MaintenanceUnauthorized("后端已启用维护凭据");
  const body = await response.json();
  if (!response.ok || body.code !== 0) throw new Error(body.message || "选择目录失败");
  if (body.data === null) return null;
  if (
    !/^local-import-[0-9a-f]{64}$/.test(body.data?.session) ||
    !/^[0-9a-f]{64}$/.test(body.data?.rootId)
  )
    throw new Error("目录选择响应无效");
  return body.data;
}

export const labels = {
  "preview-import": "选择目录与预览",
  "import-selected": "导入选中漫画",
  "library-health": "书库健康检查",
  "preview-missing": "缺失预览",
  "preview-organize": "整理预览",
  sync: "同步漫画",
  "fix-chapter-order": "章节排序修复",
};
export const states = {
  running: "执行中",
  finalizing: "缓存收尾中",
  succeeded: "已完成",
  failed: "失败",
  interrupted: "已中断",
};
export const stages: Record<string, string> = {
  starting: "启动",
  validate: "参数校验",
  connect: "连接数据库",
  lock: "获取维护锁",
  scan: "扫描",
  "missing-check": "复核缺失候选",
  import: "导入",
  "mark-missing": "标记缺失",
  save: "保存",
  cache: "子进程缓存处理",
  close: "关闭连接",
  repair: "修复排序",
  copy: "复制并校验图片",
  verify: "复核目录",
  "main-cache": "主服务缓存收尾",
};
const endpoint = "/api/admin/maintenance/jobs";

function isSummary(value: unknown): value is MaintenanceSummary {
  if (!value || typeof value !== "object") return false;
  const job = value as MaintenanceSummary;
  return (
    typeof job.id === "string" &&
    job.operation in labels &&
    job.status in states &&
    typeof job.startedAt === "string"
  );
}

function isJob(value: unknown): value is Job {
  return isSummary(value) && "result" in value;
}

async function request(
  url: string,
  token: string,
  signal: AbortSignal,
  operation?: MaintenanceInput,
) {
  const response = await apiFetch(url, {
    method: operation ? "POST" : "GET",
    cache: "no-store",
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(operation ? { "Content-Type": "application/json" } : {}),
    },
    ...(operation ? { body: JSON.stringify(operation) } : {}),
  });
  if (response.status === 401) {
    const body = await response.json().catch(() => null);
    throw new MaintenanceUnauthorized(
      typeof body?.message === "string" ? body.message : "维护凭据无效",
    );
  }
  const body = await response.json();
  if (!response.ok || body.code !== 0)
    throw new Error(typeof body.message === "string" ? body.message : "任务请求失败");
  return body.data as unknown;
}

export async function listJobs(token: string, signal: AbortSignal) {
  const data = await request(endpoint + "?imports=1", token, signal);
  if (!Array.isArray(data) || !data.every(isSummary)) throw new Error("任务列表格式无效");
  return data;
}

export async function getJob(id: string, token: string, signal: AbortSignal) {
  const data = await request(endpoint + "/" + id, token, signal);
  if (!isJob(data)) throw new Error("任务详情格式无效");
  return data;
}

export async function submitJob(operation: MaintenanceInput, token: string, signal: AbortSignal) {
  const data = await request(endpoint, token, signal, operation);
  if (!isJob(data)) throw new Error("任务提交响应无效");
  return data;
}
