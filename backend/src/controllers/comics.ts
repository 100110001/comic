import type { Request, Response } from "express";
import {
  getComicDetail,
  getComics,
  getRandomComics,
  openComicSourceDirectory,
} from "../services/comics";
import { ok, fail } from "../utils/response";

export async function openComicDirectoryController(
  req: Request,
  res: Response,
) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return fail(res, "漫画 ID 无效");
  try {
    const result = await openComicSourceDirectory(id);
    if (!result) return fail(res, "漫画不存在", 1, 404);
    ok(res, result);
  } catch (error) {
    fail(
      res,
      error instanceof Error && !("code" in error)
        ? error.message
        : "打开漫画原文件目录失败",
      1,
      500,
    );
  }
}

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

export async function getComicsController(req: Request, res: Response) {
  try {
    const pageOffset = Math.max(1, parseInt(String(req.query.pageOffset ?? 1)));
    const random = req.query.random === "1";
    const recent = !random && req.query.sort === "recent";
    const seed = parseInt(String(req.query.seed ?? ""));
    const hasSeed = Number.isInteger(seed);
    const pageSize = Math.min(
      random ? 500 : 100,
      Math.max(1, parseInt(String(req.query.pageSize ?? 20))),
    );
    const keyword = String(req.query.keyword ?? "").trim();

    const { rows, total } = await getComics({
      pageOffset,
      pageSize,
      keyword,
      random,
      recent,
      seed: hasSeed ? seed : undefined,
    });
    ok(res, rows, { pageOffset, pageSize, total });
  } catch {
    fail(res, "Failed to fetch comics", 1, 500);
  }
}

export async function getRandomComicsController(req: Request, res: Response) {
  try {
    const size = Math.min(
      100,
      Math.max(1, parseInt(String(req.query.pageSize ?? 30))),
    );
    res.setHeader("Cache-Control", "no-store");
    const rows = await getRandomComics(size);
    ok(res, rows, { pageSize: size, total: rows.length });
  } catch {
    fail(res, "Failed to fetch random comics", 1, 500);
  }
}
