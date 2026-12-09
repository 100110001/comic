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

export const router: Router = Router();

router.get("/health", healthController);
router.get("/ready", readyController);
router.get("/admin/dashboard", dashboardController);

router.use("/comics", comicsRouter);
router.use("/chapters", chaptersRouter);
router.use("/favorite-authors", favoriteAuthorsRouter);
router.use("/mine", mineRouter);

router.use("/super-resolution", superResolutionRouter);

router.use("/images", imagesRouter);
