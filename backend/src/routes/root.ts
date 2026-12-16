import { Router } from "express";
import { serviceInfoController } from "../controllers/system";
import { router as apiRouter } from "./index";

export const router: Router = Router();

router.get("/", serviceInfoController);
router.use("/api", apiRouter);
