import { captureRequestRoute } from "../middleware/request-route";
import { Router } from "express";
import { getChapterImagesController } from "../controllers/chapters";

export const chaptersRouter: Router = Router();
const captureRoute = captureRequestRoute("/api/chapters");
chaptersRouter.get("/:id/images", captureRoute, getChapterImagesController);
