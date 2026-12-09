import express from "express";
import path from "path";
import cors from "cors";
import morgan from "morgan";
import { router } from "./routes/index";
import { pagesRouter } from "./routes/pages";
import { config } from "./config";
import { imageTransferLimit } from "./middleware/image-transfer-limit";
import { readingProgressJson } from "./middleware/reading-progress-json";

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
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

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
