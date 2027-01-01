import { RESPONSE_ALREADY_SENT } from "@hono/node-server/utils/response";
import send from "send";
import { realpath } from "node:fs/promises";
import path from "node:path";
import { encodedPath, type HttpContext } from "../utils/http.ts";

// send 直接操作 Node 响应，复用原有的条件请求、单段范围与断流清理能力。
export function staticImages(root: string) {
  return async (c: HttpContext) => {
    if (!root || !c.env?.outgoing) return c.notFound();
    const { incoming, outgoing } = c.env;
    const original = encodedPath(c);
    if (!original.startsWith("/static/")) return c.notFound();
    const encoded = original.slice("/static/".length);
    let relative: string;
    try {
      relative = decodeURIComponent(encoded);
    } catch {
      throw Object.assign(new Error(), { status: 400 });
    }
    if (
      /[\\:\0]/.test(relative) ||
      relative.split("/").some((segment) => !segment || segment.startsWith("."))
    )
      return c.notFound();
    try {
      const [base, file] = await Promise.all([
        realpath(root),
        realpath(path.join(root, relative)),
      ]);
      const resolved = path.relative(base, file);
      if (
        !resolved ||
        path.isAbsolute(resolved) ||
        resolved === ".." ||
        resolved.startsWith(".." + path.sep)
      )
        return c.notFound();
    } catch {
      return c.notFound();
    }
    if (outgoing.destroyed) return RESPONSE_ALREADY_SENT;
    c.res.headers.forEach((value, name) => outgoing.setHeader(name, value));
    return new Promise<Response>((resolve, reject) => {
      const finish = () => resolve(RESPONSE_ALREADY_SENT);
      outgoing.once("finish", finish);
      outgoing.once("close", finish);
      send(incoming, encoded, {
        root,
        maxAge: "1h",
        index: false,
        dotfiles: "deny",
      })
        .once("directory", () => resolve(c.notFound()))
        .once("error", reject)
        .pipe(outgoing);
    });
  };
}
