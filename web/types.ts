// 此文件由 backend 的 npm run types:web 自动生成，请勿手动修改。

export type MaintenanceInput =
  | { operation: "preview-missing" | "preview-organize" }
  | { operation: "sync"; previewId: string; confirmed: true }
  | { operation: "fix-chapter-order"; confirmed: true };

export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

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
  list: {
    response: ApiResponse<Omit<MaintenanceJob, "result">[] | null>;
  };
  detail: {
    params: {
      id: string;
    };
    response: ApiResponse<MaintenanceJob | null>;
  };
}
