import { Router } from "express";
import { getChapterImagesController } from "../controllers/chapters";

export const chaptersRouter: Router = Router();
chaptersRouter.get("/:id/images", getChapterImagesController);
