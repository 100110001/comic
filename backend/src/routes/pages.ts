import { Router } from "express";
import { homePageController } from "../controllers/pages";

export const pagesRouter: Router = Router();
pagesRouter.get(
  [
    "/",
    "/requests.html",
    "/super-resolution-monitor.html",
    "/api-debug.html",
    "/maintenance.html",
  ],
  homePageController,
);
