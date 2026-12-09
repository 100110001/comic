import type { Request, Response } from "express";
import { getComicDetail } from "../services/comics";
import { ok, fail } from "../utils/response";

// ID 已由路由在缓存之前验证并规范化。
export async function getComicDetailController(req: Request, res: Response) {
  try {
    const comic = await getComicDetail(Number(req.params.id));
    if (!comic) return fail(res, "Comic not found", 1, 404);
    ok(res, comic);
  } catch {
    fail(res, "Failed to fetch comic", 1, 500);
  }
}
