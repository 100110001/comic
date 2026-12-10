import type { Request, Response } from "express";
import { z } from "zod";
import { maintenanceInput } from "../utils/maintenance-input";
import { fail, ok } from "../utils/response";
import {
  startMaintenance,
  listMaintenanceJobs,
  getMaintenanceJob,
} from "../services/maintenance";
import { ServiceError } from "../services/service-error";
import { logFailure } from "../utils/failure-log";

function failure(res: Response, error: unknown) {
  if (error instanceof ServiceError)
    return fail(res, error.message, 1, error.reason === "conflict" ? 409 : 404);
  logFailure("maintenance.preview", error, res.locals.requestId);
  fail(res, "维护任务处理失败", 1, 500);
}
export function createMaintenanceController(req: Request, res: Response) {
  const input = maintenanceInput.safeParse(req.body);
  if (!input.success)
    return fail(
      res,
      "维护参数无效：写操作必须明确确认，同步还需缺失预览编号；不接受目录或命令",
    );
  try {
    const job = startMaintenance(input.data);
    res.status(202);
    ok(res, job);
  } catch (error) {
    failure(res, error);
  }
}
export function listMaintenanceController(_req: Request, res: Response) {
  ok(res, listMaintenanceJobs());
}
export function getMaintenanceController(req: Request, res: Response) {
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) return fail(res, "无效任务编号");
  try {
    ok(res, getMaintenanceJob(id.data));
  } catch (error) {
    failure(res, error);
  }
}
