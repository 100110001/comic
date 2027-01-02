import { maintenanceInput } from "../contracts/maintenance-input.ts";
import { workspaceAuth } from "../middleware/maintenance-auth.ts";
import {
  workspaceController,
  uploadController,
} from "../controllers/workspace.ts";
import { requireWritable } from "../middleware/read-only.ts";
import { Hono } from "hono";
import type { HttpEnv } from "../utils/http.ts";
import { maintenanceAuth, pickerAuth } from "../middleware/maintenance-auth.ts";
import { captureRoute } from "../middleware/request-route.ts";
import {
  createMaintenanceController,
  getMaintenanceController,
  listMaintenanceController,
  pickImportController,
  reportController,
  downloadController,
} from "../controllers/maintenance.ts";

export const maintenanceRouter = new Hono<HttpEnv>();
maintenanceRouter.post(
  "/pick",
  captureRoute,
  pickerAuth,
  requireWritable,
  pickImportController,
);
maintenanceRouter.post(
  "/workspace",
  captureRoute,
  workspaceAuth,
  requireWritable,
  workspaceController,
);
maintenanceRouter.post(
  "/uploads/:id/:index",
  captureRoute,
  workspaceAuth,
  requireWritable,
  uploadController,
);
maintenanceRouter.use(maintenanceAuth);
maintenanceRouter.post(
  "/jobs",
  captureRoute,
  (c, next) => {
    const p = maintenanceInput.safeParse(c.get("body"));
    if (
      p.success &&
      p.data.operation === "database" &&
      ["list", "check", "verify"].includes(p.data.command.action)
    )
      return next();
    return p.success &&
      [
        "review",
        "library-health",
        "preview-missing",
        "preview-organize",
      ].includes(p.data.operation)
      ? next()
      : requireWritable(c, next);
  },
  createMaintenanceController,
);
maintenanceRouter.get("/jobs", captureRoute, listMaintenanceController);
maintenanceRouter.get("/jobs/:id", captureRoute, getMaintenanceController);

maintenanceRouter.get("/jobs/:id/report", captureRoute, reportController);

maintenanceRouter.get("/backups/:id", captureRoute, downloadController);
