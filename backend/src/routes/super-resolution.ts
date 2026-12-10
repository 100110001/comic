import { captureRequestRoute } from "../middleware/request-route";
import { Router } from "express";
import {
  getSuperResolutionPolicyController,
  submitSuperResolutionJobsController,
  getSuperResolutionMonitorController,
  getSuperResolutionJobsController,
  getSuperResolutionFileController,
  clearSuperResolutionCacheController,
} from "../controllers/super-resolution";

export const superResolutionRouter: Router = Router();
const captureRoute = captureRequestRoute("/api/super-resolution");
superResolutionRouter.get(
  "/policy",
  captureRoute,
  getSuperResolutionPolicyController,
);
superResolutionRouter.post(
  "/jobs",
  captureRoute,
  submitSuperResolutionJobsController,
);
superResolutionRouter.get(
  "/monitor",
  captureRoute,
  getSuperResolutionMonitorController,
);
superResolutionRouter.get(
  "/jobs",
  captureRoute,
  getSuperResolutionJobsController,
);
superResolutionRouter.get(
  "/files/:key",
  captureRoute,
  getSuperResolutionFileController,
);
superResolutionRouter.delete(
  "/cache",
  captureRoute,
  clearSuperResolutionCacheController,
);
