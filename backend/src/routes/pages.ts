import { Router } from "express";
import { homePageController } from "../controllers/pages";

export const pagesRouter: Router = Router();
pagesRouter.get("/", homePageController);
