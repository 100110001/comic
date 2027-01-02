import { apiDownload } from "../utils/contract-response.ts";
import { downloadSnapshot } from "../services/database/snapshots.ts";
import { reportQuery } from "../contracts/report.ts";
import { readReport } from "../services/maintenance/report.ts";
import { apiOk } from "../utils/contract-response.ts";
import { type HttpContext } from "../utils/http.ts";
import {
  maintenanceInput,
  maintenanceIdSchema,
} from "../contracts/maintenance-input.ts";
import { fail } from "../utils/response.ts";
import {
  startMaintenance,
  listMaintenanceJobs,
  getMaintenanceJob,
} from "../services/maintenance.ts";
import { ServiceError } from "../services/service-error.ts";
import { logFailure } from "../utils/failure-log.ts";
import { chooseImportSource } from "../services/import-picker.ts";

export async function pickImportController(c: HttpContext) {
  if (
    c.get("body") !== undefined ||
    new URL(c.req.url).search ||
    c.req.header("content-type")
  )
    return fail(c, "选择目录不接受路径或参数");
  try {
    const result = await chooseImportSource(
      c.req.header("origin")!,
      c.req.raw.signal,
    );
    return apiOk("POST /api/admin/maintenance/pick", c, result);
  } catch (error) {
    if (error instanceof ServiceError) return failure(c, error);
    return fail(
      c,
      "无法打开目录选择框或选择超时。请确认后端在 Windows 交互桌面运行，或连接维护服务使用预设目录",
      1,
      503,
    );
  }
}

function failure(c: HttpContext, error: unknown) {
  if (error instanceof ServiceError)
    return fail(c, error.message, 1, error.reason === "conflict" ? 409 : 404);
  logFailure("maintenance.preview", error, c.get("requestId"));
  return fail(c, "维护任务处理失败", 1, 500);
}
export function createMaintenanceController(c: HttpContext) {
  const input = maintenanceInput.safeParse(c.get("body"));
  if (!input.success)
    return fail(
      c,
      "维护参数无效：写操作必须明确确认，同步还需缺失预览编号；不接受目录或命令",
    );
  try {
    const scope = c.get("importScope");
    if (
      scope &&
      !(input.data.operation === "preview-import"
        ? input.data.trail[0] === scope.rootId
        : input.data.operation === "import-selected" &&
          scope.jobs.has(input.data.previewId))
    )
      return fail(c, "当前页面只能导入手动选择的目录", 1, 403);
    const job = startMaintenance(input.data, scope?.directory);
    if (scope) {
      scope.jobs.add(job.id);
      if (scope.jobs.size > 20)
        scope.jobs.delete(scope.jobs.values().next().value!);
    }
    c.status(202);
    return apiOk("POST /api/admin/maintenance/jobs", c, job);
  } catch (error) {
    return failure(c, error);
  }
}
export function listMaintenanceController(c: HttpContext) {
  // 旧管理端遇到未知任务类型会拒绝整份列表，只有新管理端主动请求导入记录。
  const scope = c.get("importScope");
  const jobs = listMaintenanceJobs().filter(
    (job) =>
      (!scope || scope.jobs.has(job.id)) &&
      (c.req.query("tools") === "1" ||
        !["review", "apply-review", "database", "clear-cache"].includes(
          job.operation,
        )),
  );
  return apiOk(
    "GET /api/admin/maintenance/jobs",
    c,
    c.req.query("imports") === "1"
      ? jobs
      : jobs.filter(
          (j) =>
            j.operation !== "preview-import" &&
            j.operation !== "import-selected",
        ),
  );
}
export function getMaintenanceController(c: HttpContext) {
  const id = maintenanceIdSchema.safeParse(c.req.param("id"));
  if (!id.success) return fail(c, "无效任务编号");
  const scope = c.get("importScope");
  if (scope && !scope.jobs.has(id.data)) return fail(c, "任务不存在", 1, 404);
  try {
    return apiOk(
      "GET /api/admin/maintenance/jobs/:id",
      c,
      getMaintenanceJob(id.data),
    );
  } catch (error) {
    return failure(c, error);
  }
}

export function reportController(c: HttpContext) {
  if (c.get("importScope")) return fail(c, "导入授权不能读取维护报告", 1, 403);
  const id = maintenanceIdSchema.safeParse(c.req.param("id")),
    query = reportQuery.safeParse(c.req.query());
  if (!id.success || !query.success) return fail(c, "报告参数无效");
  try {
    if (getMaintenanceJob(id.data).status !== "succeeded")
      return fail(c, "报告尚不可用", 1, 409);
    const data = readReport(id.data, query.data);
    if (data)
      return apiOk("GET /api/admin/maintenance/jobs/:id/report", c, data);
  } catch {
    /* 对外隐藏临时路径 */
  }
  return fail(c, "报告已过期或不可用，请重新检查", 1, 404);
}

export function downloadController(c: HttpContext): Response {
  if (c.get("importScope")) return fail(c, "导入授权不能下载快照", 1, 403);
  const id = c.req.param("id"),
    stamp = c.req.query("stamp");
  if (
    !id ||
    !maintenanceIdSchema.safeParse(id).success ||
    !stamp ||
    !/^[a-f0-9]{64}$/.test(stamp) ||
    Object.keys(c.req.query()).length !== 1
  )
    return fail(c, "快照标识无效");
  try {
    return apiDownload(
      "GET /api/admin/maintenance/backups/:id",
      downloadSnapshot(id, stamp),
    );
  } catch {
    return fail(c, "快照不可用，请刷新列表", 1, 404);
  }
}
