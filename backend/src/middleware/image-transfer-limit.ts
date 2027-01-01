import type { Middleware } from "../utils/http.ts";
import { RESPONSE_ALREADY_SENT } from "@hono/node-server/utils/response";
import { fail } from "../utils/response.ts";
/** 原图传输共享额度；等待期间不进入静态文件处理，不提前打开文件。 */
export function imageTransferLimit({
  concurrency = 1,
  maxQueued = 256,
  waitMs = 60_000,
  transferMs = 120_000,
} = {}): Middleware {
  if (
    ![concurrency, maxQueued, waitMs, transferMs].every(
      (value) => Number.isSafeInteger(value) && value > 0,
    )
  ) {
    throw new Error("图片传输额度与超时必须为正整数");
  }
  let active = 0;
  const waiting = new Set<() => void>();

  function drain() {
    while (active < concurrency && waiting.size > 0) {
      const start = waiting.values().next().value!;
      waiting.delete(start);
      start();
    }
  }

  return async (c, next) => {
    const res = c.env?.outgoing;
    if (!res) return next();
    const unavailable = () => {
      c.header("Retry-After", "1");
      c.header("Cache-Control", "no-store");
      return fail(c, "图片加载繁忙，请稍后重试", 503, 503);
    };
    if (active >= concurrency && waiting.size >= maxQueued)
      return unavailable();
    const admitted = await new Promise<boolean>((resolve) => {
      let started = false;
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      function release() {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        res.off("finish", release);
        res.off("close", release);
        waiting.delete(start);
        if (started) active--;
        else resolve(false);
        drain();
      }
      function start() {
        if (settled) return;
        clearTimeout(timer);
        if (res.destroyed || c.env.incoming.aborted) return release();
        started = true;
        active++;
        timer = setTimeout(() => res.destroy(), transferMs);
        timer.unref();
        resolve(true);
      }
      res.once("finish", release);
      res.once("close", release);
      if (active < concurrency) start();
      else {
        waiting.add(start);
        timer = setTimeout(release, waitMs);
        timer.unref();
      }
    });
    if (res.destroyed || c.env.incoming.aborted) return RESPONSE_ALREADY_SENT;
    if (!admitted) return unavailable();
    return next();
  };
}
