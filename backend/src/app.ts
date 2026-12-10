import express from "express";
import type { ErrorRequestHandler } from "express";
import { fail } from "./utils/response";
import path from "path";
import cors from "cors";
import morgan from "morgan";
import { router } from "./routes/index";
import { pagesRouter } from "./routes/pages";
import { webRoot } from "./controllers/pages";
import { config } from "./config";
import { imageTransferLimit } from "./middleware/image-transfer-limit";
import { requestContext } from "./middleware/request-context";
import { requestError } from "./middleware/request-error";
import { localLog } from "./utils/local-log";
import {
  readingProgressJson,
  imageReferencesJson,
} from "./middleware/reading-progress-json";

import { observeRequests } from "./services/request-monitor";

const app: express.Express = express();

app.use(requestContext);
morgan.token("request-id", (_req, res) =>
  String(res.getHeader("X-Request-Id") ?? "-"),
);
// 不解码路径、不记录查询串；转义控制字符以保持每条日志只有一行。
morgan.token("safe-path", (_req, res) =>
  JSON.stringify((res as express.Response).locals.requestPath),
);
app.use(
  morgan(
    "[:date[iso]] :request-id :method :safe-path :status :response-time ms",
    {
      stream: {
        write(line) {
          localLog.write("access", line);
          try {
            process.stdout.write(line);
          } catch {
            // 终端不可写不影响响应和文件记录。
          }
        },
      },
    },
  ),
);
app.use(cors({ exposedHeaders: ["X-Request-Id"] }));
app.use(observeRequests);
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

// 只暴露构建资源；未知 API、图片和静态资源不回退为 HTML。
app.use(
  "/assets",
  express.static(path.join(webRoot, "assets"), {
    index: false,
    dotfiles: "deny",
    redirect: false,
    maxAge: "1y",
    immutable: true,
  }),
);
app.use(
  "/static",
  imageTransferLimit({ concurrency: config.imageMaxConcurrentReads }),
  express.static(config.comicRoot, {
    maxAge: "1h",
  }),
);
app.use("/api", router);
app.use("/api", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  fail(res, "接口不存在", 1, 404);
});
app.use(requestError);

export default app;
