import express from "express";
import type { ErrorRequestHandler } from "express";
import { fail } from "./utils/response";
import path from "path";
import cors from "cors";
import morgan from "morgan";
import { router } from "./routes/index";
import { pagesRouter } from "./routes/pages";
import { config } from "./config";
import { imageTransferLimit } from "./middleware/image-transfer-limit";
import {
  readingProgressJson,
  imageReferencesJson,
} from "./middleware/reading-progress-json";

import { observeRequests } from "./services/request-monitor";

const app: express.Express = express();

app.use(cors());
app.use(observeRequests);
morgan.token("decoded-url", (req) => {
  try {
    return decodeURIComponent(req.url ?? "");
  } catch {
    return req.url ?? "";
  }
});
app.use(morgan("[:date[iso]] :method :decoded-url :status :response-time ms"));
app.put("/api/comics/:id/progress", readingProgressJson);
app.post("/api/images/resolve", imageReferencesJson);
app.post("/api/super-resolution/jobs", imageReferencesJson);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// 仅统一正文解析错误；不把业务异常或依赖故障伪装为参数错误。
const bodyParseError: ErrorRequestHandler = (error, _req, res, next) => {
  if (error?.type === "entity.parse.failed") {
    fail(res, "请求正文格式无效", 1, 400);
  } else if (error?.type === "entity.too.large") {
    fail(res, "请求正文过大", 1, 413);
  } else {
    next(error);
  }
};
app.use(bodyParseError);

app.use(pagesRouter);

app.use(express.static(path.join(process.cwd(), "public")));
app.use(
  "/static",
  imageTransferLimit({ concurrency: config.imageMaxConcurrentReads }),
  express.static(config.comicRoot, {
    maxAge: "1h",
  }),
);
app.use("/api", router);

export default app;
