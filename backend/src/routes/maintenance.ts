import { Router } from "express";
import { maintenanceAuth } from "../middleware/maintenance-auth";
import { captureRequestRoute } from "../middleware/request-route";
import {
  createMaintenanceController,
  getMaintenanceController,
  listMaintenanceController,
} from "../controllers/maintenance";

export const maintenanceRouter: Router = Router();
const captureRoute = captureRequestRoute("/api/admin/maintenance");
maintenanceRouter.use(maintenanceAuth);
maintenanceRouter.post("/jobs", captureRoute, createMaintenanceController);
maintenanceRouter.get("/jobs", captureRoute, listMaintenanceController);
maintenanceRouter.get("/jobs/:id", captureRoute, getMaintenanceController);
