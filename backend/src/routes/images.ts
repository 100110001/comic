import { captureRequestRoute } from "../middleware/request-route";
import { Router } from "express";
import { resolveImagesController } from "../controllers/images";

export const imagesRouter: Router = Router();
const captureRoute = captureRequestRoute("/api/images");
imagesRouter.post("/resolve", captureRoute, resolveImagesController);
