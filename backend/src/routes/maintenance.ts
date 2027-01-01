import { requireWritable } from "../middleware/read-only.ts";
import { Hono } from "hono";
import type { HttpEnv } from "../utils/http.ts";
import { maintenanceAuth } from "../middleware/maintenance-auth.ts";
import { captureRoute } from "../middleware/request-route.ts";
import {
  createMaintenanceController,
  getMaintenanceController,
  listMaintenanceController,
} from "../controllers/maintenance.ts";

export const maintenanceRouter = new Hono<HttpEnv>();
maintenanceRouter.use(maintenanceAuth);
maintenanceRouter.post(
  "/jobs",
  captureRoute,
  requireWritable,
  createMaintenanceController,
);
maintenanceRouter.get("/jobs", captureRoute, listMaintenanceController);
maintenanceRouter.get("/jobs/:id", captureRoute, getMaintenanceController);
