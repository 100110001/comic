// 业务失败原因由控制器映射为 HTTP 状态，服务不依赖 Express。
export class ServiceError extends Error {
  constructor(
    readonly reason: "not_found" | "invalid_input" | "conflict",
    message: string,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}
