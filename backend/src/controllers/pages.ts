import type { NextFunction, Request, Response } from "express";
import path from "node:path";

// src/controllers 与 dist/controllers 具有相同深度，避免依赖启动目录。
export const webRoot = path.resolve(__dirname, "../../../web/dist");

export function homePageController(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  res.setHeader("Cache-Control", "no-store");
  res.sendFile(path.join(webRoot, "index.html"), (error) => {
    if (!error) return;
    if (res.headersSent) return next(error);
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      res
        .status(503)
        .type("text")
        .send("管理端尚未构建，请先在 web 目录执行 pnpm run build。");
      return;
    }
    next(error);
  });
}
