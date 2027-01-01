import { Hono } from "hono";
import type { HttpEnv } from "../utils/http.ts";
import { serviceInfoController } from "../controllers/system.ts";
import { router as apiRouter } from "./index.ts";

export const router = new Hono<HttpEnv>();

router.get("/", serviceInfoController);
router.route("/api", apiRouter);
