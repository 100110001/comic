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
superResolutionRouter.get("/policy", getSuperResolutionPolicyController);
superResolutionRouter.post("/jobs", submitSuperResolutionJobsController);
superResolutionRouter.get("/monitor", getSuperResolutionMonitorController);
superResolutionRouter.get("/jobs", getSuperResolutionJobsController);
superResolutionRouter.get("/files/:key", getSuperResolutionFileController);
superResolutionRouter.delete("/cache", clearSuperResolutionCacheController);
