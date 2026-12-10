import { captureRequestRoute } from "../middleware/request-route";
import {
  healthController,
  readyController,
  dashboardController,
} from "../controllers/system";
import { Router } from "express";
import { comicsRouter } from "./comics";
import { chaptersRouter } from "./chapters";
import { favoriteAuthorsRouter } from "./favorite-authors";
import { mineRouter } from "./mine";

import { superResolutionRouter } from "./super-resolution";
import { imagesRouter } from "./images";
import { maintenanceRouter } from "./maintenance";

export const router: Router = Router();
const captureRoute = captureRequestRoute("/api");

router.get("/health", captureRoute, healthController);
router.get("/ready", captureRoute, readyController);
router.get("/admin/dashboard", captureRoute, dashboardController);
router.use("/admin/maintenance", maintenanceRouter);

router.use("/comics", comicsRouter);
router.use("/chapters", chaptersRouter);
router.use("/favorite-authors", favoriteAuthorsRouter);
router.use("/mine", mineRouter);

router.use("/super-resolution", superResolutionRouter);

router.use("/images", imagesRouter);
