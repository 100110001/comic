import { Router } from "express";
import { resolveImagesController } from "../controllers/images";

export const imagesRouter: Router = Router();
imagesRouter.post("/resolve", resolveImagesController);
