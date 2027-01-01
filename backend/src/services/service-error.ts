// 业务失败原因由控制器映射为 HTTP 状态，服务不依赖 HTTP 框架。
export class ServiceError extends Error {
  readonly reason: "not_found" | "invalid_input" | "conflict";
  constructor(reason: ServiceError["reason"], message: string) {
    super(message);
    this.reason = reason;
    this.name = "ServiceError";
  }
}

// 仅目录服务显式构造的中文业务提示可返回客户端。
export class ComicDirectoryError extends Error {}
