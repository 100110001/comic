import type { Request, Response } from "express";
import path from "node:path";

export function homePageController(_req: Request, res: Response) {
  res.sendFile(path.join(process.cwd(), "public", "index.html"));
}
