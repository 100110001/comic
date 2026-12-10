import type { MaintenanceInput } from "../utils/maintenance-input";
import type { ApiResponse } from "../utils/response";

export type { MaintenanceInput };
export type { ApiResponse };

export interface MaintenanceJob {
  id: string;
  operation: MaintenanceInput["operation"];
  status: "running" | "finalizing" | "succeeded" | "failed" | "interrupted";
  startedAt: string;
  completedAt?: string;
  result?: Record<string, unknown>;
  message?: string;
  terminationPending?: boolean;
  stage?: string;
  mainCache?: "paused" | "invalidated" | "disabled";
}

// 只登记公开 HTTP 契约，不导出 worker IPC 或服务端依赖。
export interface MaintenanceApi {
  create: {
    body: MaintenanceInput;
    response: ApiResponse<MaintenanceJob | null>;
  };
  list: { response: ApiResponse<Omit<MaintenanceJob, "result">[] | null> };
  detail: {
    params: { id: string };
    response: ApiResponse<MaintenanceJob | null>;
  };
}
