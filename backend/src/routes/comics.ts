import { cacheResponse } from "../middleware/api-cache";
import { invalidateApiCache } from "../db/redis";
import { Router } from "express";
import type { Request, Response } from "express";
import { db } from "../db/knex";
import { ok, fail } from "../utils/response";
import { positiveIdSchema } from "../utils/route-input";
import { config } from "../config";
import {
  openComicDirectory,
  resolveComicDirectory,
} from "../services/comic-directory";

export function comicQuery() {
  return db("comics")
    .whereNull("comics.deleted_at")
    .select(
      "comics.id",
      "comics.title",
      "comics.author",
      "comics.cover_path",
      "comics.created_at",
      db.raw("COUNT(DISTINCT chapters.id) as chapter_count"),
      db.raw("COUNT(DISTINCT images.id) as image_count"),
      db.raw("COUNT(DISTINCT favorites.comic_id) > 0 as favorited"),
    )
    .leftJoin("chapters", "comics.id", "chapters.comic_id")
    .leftJoin("images", "chapters.id", "images.chapter_id")
    .leftJoin("favorites", "favorites.comic_id", "comics.id")
    .groupBy("comics.id");
}

export const comicsRouter: Router = Router();

// 列表（分页 + 搜索）
comicsRouter.get(
  "/",
  cacheResponse(
    (req) => {
      const random = req.query.random === "1";
      const recent = !random && req.query.sort === "recent";
      const seed = parseInt(String(req.query.seed ?? ""));
      if (random && !Number.isInteger(seed)) return null;
      return [
        "comics",
        Math.max(1, parseInt(String(req.query.pageOffset ?? 1))),
        Math.min(
          random ? 500 : 100,
          Math.max(1, parseInt(String(req.query.pageSize ?? 20))),
        ),
        String(req.query.keyword ?? "").trim(),
        recent,
        random,
        random ? seed : null,
      ];
    },
    () => ["catalog"],
  ),
  async (req: Request, res: Response) => {
    try {
      const pageOffset = Math.max(
        1,
        parseInt(String(req.query.pageOffset ?? 1)),
      );
      const random = req.query.random === "1";
      const recent = !random && req.query.sort === "recent";
      const seed = parseInt(String(req.query.seed ?? ""));
      const hasSeed = Number.isInteger(seed);
      const pageSize = Math.min(
        random ? 500 : 100,
        Math.max(1, parseInt(String(req.query.pageSize ?? 20))),
      );
      const keyword = String(req.query.keyword ?? "").trim();

      let query = comicQuery();
      if (keyword) {
        query = query.where(function () {
          this.where("comics.title", "like", `%${keyword}%`).orWhere(
            "comics.author",
            "like",
            `%${keyword}%`,
          );
        });
      }

      let totalQuery = db("comics").whereNull("comics.deleted_at");
      if (keyword) {
        totalQuery = totalQuery.where(function () {
          this.where("comics.title", "like", `%${keyword}%`).orWhere(
            "comics.author",
            "like",
            `%${keyword}%`,
          );
        });
      }
      const total = await totalQuery
        .countDistinct({ total: "comics.id" })
        .first()
        .then((r) => Number(r!.total));
      const ordered = random
        ? hasSeed
          ? query.orderByRaw("RAND(?)", [seed])
          : query.orderByRaw("RAND()")
        : recent
          ? query
              .orderBy("comics.created_at", "desc")
              .orderBy("comics.id", "desc")
          : query.orderBy("comics.title");
      const rows = await ordered
        .limit(pageSize)
        .offset((pageOffset - 1) * pageSize);

      ok(res, rows, { pageOffset, pageSize, total });
    } catch {
      fail(res, "Failed to fetch comics", 1, 500);
    }
  },
);

// 随机（必须在 /:id 前注册）
comicsRouter.get("/random", async (req: Request, res: Response) => {
  try {
    const size = Math.min(
      100,
      Math.max(1, parseInt(String(req.query.pageSize ?? 30))),
    );
    res.setHeader("Cache-Control", "no-store");
    const rows = await comicQuery().orderByRaw("RAND()").limit(size);
    ok(res, rows, { pageSize: size, total: rows.length });
  } catch {
    fail(res, "Failed to fetch random comics", 1, 500);
  }
});

// 详情
comicsRouter.get(
  "/:id",
  (req, res, next) => {
    const parsedId = positiveIdSchema.safeParse(req.params.id);
    if (!parsedId.success) return fail(res, "漫画 ID 必须为正安全整数");
    req.params.id = String(parsedId.data);
    next();
  },
  cacheResponse(
    (req) => ["comic", Number(req.params.id)],
    (req) => [`detail:${Number(req.params.id)}`, "author-details"],
  ),
  async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);

      const comic = await comicQuery().where("comics.id", id).first();
      if (!comic) return fail(res, "Comic not found", 1, 404);

      const chapters = await db("chapters")
        .select("id", "title", "sort_order")
        .where({ comic_id: id })
        .orderBy("sort_order");

      const favorite = await db("favorites").where({ comic_id: id }).first();
      const progress = await db("reading_progress")
        .where({ comic_id: id })
        .first();
      const authorFav =
        comic.author != null
          ? await db("favorite_authors").where({ author: comic.author }).first()
          : null;
      ok(res, {
        ...comic,
        favorited: !!favorite,
        authorFavorited: !!authorFav,
        progress: progress
          ? {
              chapterId: progress.chapter_id,
              pageNumber: progress.page_number,
            }
          : null,
        chapters,
      });
    } catch {
      fail(res, "Failed to fetch comic", 1, 500);
    }
  },
);

// 打开后端电脑上的漫画原文件目录，只接收漫画 ID。
comicsRouter.post(
  "/:id/open-directory",
  async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return fail(res, "漫画 ID 无效");
    try {
      const comic = await db("comics")
        .whereNull("deleted_at")
        .select("cover_path")
        .where({ id })
        .first();
      if (!comic) return fail(res, "漫画不存在", 1, 404);
      const directory = await resolveComicDirectory(
        config.comicRoot,
        comic.cover_path,
      );
      await openComicDirectory(directory);
      ok(res, { comicId: id });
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
  },
);

// 更新阅读进度（每本漫画只保留一条最新记录）
comicsRouter.put("/:id/progress", async (req: Request, res: Response) => {
  try {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return fail(res, "Invalid id");

    const chapterId = parseInt(String(req.body?.chapterId));
    const pageNumber = parseInt(String(req.body?.pageNumber));
    if (isNaN(chapterId) || isNaN(pageNumber) || pageNumber < 0) {
      return fail(res, "chapterId and pageNumber are required");
    }

    const comic = await db("comics")
      .where({ id })
      .whereNull("deleted_at")
      .first();
    if (!comic) return fail(res, "Comic not found", 1, 404);

    const chapter = await db("chapters")
      .where({ id: chapterId, comic_id: id })
      .first();
    if (!chapter) return fail(res, "Chapter not found", 1, 404);

    await db("reading_progress")
      .insert({ comic_id: id, chapter_id: chapterId, page_number: pageNumber })
      .onConflict("comic_id")
      .merge({ chapter_id: chapterId, page_number: pageNumber });

    await invalidateApiCache(["recent", `detail:${id}`]);
    ok(res, { comicId: id, chapterId, pageNumber });
  } catch (err) {
    console.error("[update progress]", err);
    fail(res, "Failed to update progress", 1, 500);
  }
});

// 收藏（漫画级别开关）
comicsRouter.post("/:id/favorite", async (req: Request, res: Response) => {
  try {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return fail(res, "Invalid id");

    const comic = await db("comics")
      .where({ id })
      .whereNull("deleted_at")
      .first();
    if (!comic) return fail(res, "Comic not found", 1, 404);

    await db("favorites")
      .insert({ comic_id: id })
      .onConflict("comic_id")
      .ignore();
    await invalidateApiCache(["catalog", "favorites", `detail:${id}`]);
    ok(res, { comicId: id, favorited: true });
  } catch (err) {
    console.error("[favorite comic]", err);
    fail(res, "Failed to favorite comic", 1, 500);
  }
});

comicsRouter.delete("/:id/favorite", async (req: Request, res: Response) => {
  try {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return fail(res, "Invalid id");

    const comic = await db("comics")
      .where({ id })
      .whereNull("deleted_at")
      .first();
    if (!comic) return fail(res, "Comic not found", 1, 404);

    await db("favorites").where({ comic_id: id }).del();
    await invalidateApiCache(["catalog", "favorites", `detail:${id}`]);
    ok(res, { comicId: id, favorited: false });
  } catch (err) {
    console.error("[unfavorite comic]", err);
    fail(res, "Failed to unfavorite comic", 1, 500);
  }
});
