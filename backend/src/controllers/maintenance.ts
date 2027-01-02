import { apiOk } from "../utils/contract-response.ts";
import { type HttpContext } from "../utils/http.ts";
import {
  maintenanceInput,
  maintenanceIdSchema,
} from "../utils/maintenance-input.ts";
import { fail } from "../utils/response.ts";
import {
  startMaintenance,
  listMaintenanceJobs,
  getMaintenanceJob,
} from "../services/maintenance.ts";
import { ServiceError } from "../services/service-error.ts";
import { logFailure } from "../utils/failure-log.ts";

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
    const job = startMaintenance(input.data);
    c.status(202);
    return apiOk("POST /api/admin/maintenance/jobs", c, job);
  } catch (error) {
    return failure(c, error);
  }
}
export function listMaintenanceController(c: HttpContext) {
  // 旧管理端遇到未知任务类型会拒绝整份列表，只有新管理端主动请求导入记录。
  const jobs = listMaintenanceJobs();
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
