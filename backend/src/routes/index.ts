import { captureRoute } from "../middleware/request-route.ts";
import {
  healthController,
  readyController,
  dashboardController,
} from "../controllers/system.ts";
import { Hono } from "hono";
import type { HttpEnv } from "../utils/http.ts";
import { comicsRouter } from "./comics.ts";
import { chaptersRouter } from "./chapters.ts";
import { favoriteAuthorsRouter } from "./favorite-authors.ts";
import { mineRouter } from "./mine.ts";
import { maintenanceRouter } from "./maintenance.ts";

export const router = new Hono<HttpEnv>();

router.get("/health", captureRoute, healthController);
router.get("/ready", captureRoute, readyController);
router.get("/admin/dashboard", captureRoute, dashboardController);
router.route("/admin/maintenance", maintenanceRouter);

router.route("/comics", comicsRouter);
router.route("/chapters", chaptersRouter);
router.route("/favorite-authors", favoriteAuthorsRouter);
router.route("/mine", mineRouter);
