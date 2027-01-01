import { Hono } from "hono";
import { getRequestListener } from "@hono/node-server";
import { cors } from "hono/cors";
import { config } from "./config.ts";
import type { HttpEnv } from "./utils/http.ts";
import { fail } from "./utils/response.ts";
import { requestContext } from "./middleware/request-context.ts";
import { observeRequests } from "./services/request-monitor.ts";
import { versionCheck } from "./middleware/version.ts";
import { parseBody } from "./middleware/reading-progress-json.ts";
import { requestError } from "./middleware/request-error.ts";
import { imageTransferLimit } from "./middleware/image-transfer-limit.ts";
import { staticImages } from "./middleware/static-images.ts";
import { router } from "./routes/root.ts";

export const app = new Hono<HttpEnv>({ strict: false });
app.use(requestContext);
app.use(
  cors({
    allowMethods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE"],
    exposeHeaders: ["X-Request-Id"],
  }),
);
app.use(observeRequests);
app.use("/api/*", versionCheck);
app.use("/api/*", parseBody);
app.get(
  "/static/*",
  imageTransferLimit({ concurrency: config.imageMaxConcurrentReads }),
  staticImages(config.comicRoot),
);
app.route("/", router);
app.notFound((c) => {
  c.header("Cache-Control", "no-store");
  return fail(
    c,
    c.req.path === "/api" || c.req.path.startsWith("/api/")
      ? "接口不存在"
      : "请求资源不存在",
    1,
    404,
  );
});
app.onError(requestError);

// HTTP 监听、在途请求与限时停机仍由 server.ts 统一管理。
export default getRequestListener(app.fetch, { overrideGlobalObjects: false });
