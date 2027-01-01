import { captureRoute } from "../middleware/request-route.ts";
import { Hono } from "hono";
import type { HttpEnv } from "../utils/http.ts";
import { getChapterImagesController } from "../controllers/chapters.ts";

export const chaptersRouter = new Hono<HttpEnv>();
chaptersRouter.get("/:id/images", captureRoute, getChapterImagesController);
