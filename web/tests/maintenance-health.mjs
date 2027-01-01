// 先执行 pnpm run build。用本机 Chrome 检查构建产物，所有 API 均为进程内样本。
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";
import { promisify } from "node:util";

async function exercise() {
  const button = (name) =>
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent.trim() === name);
  async function until(check, step) {
    for (let i = 0; i < 80; i++) {
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw Error(step);
  }
  try {
    await until(() => button("检查书库"), "加载页面");
    document.querySelector(".maintenance-tools summary").click();
    if (!button("检查书库").disabled) throw Error("未授权可提交");
    async function connect(token) {
      const input = document.getElementById("maintenance-token");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, token);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await until(() => !button("连接").disabled, "输入凭据");
      button("连接").click();
    }
    await connect("x".repeat(32));
    await until(() => document.body.innerText.includes("测试拒绝"), "显示授权错误");
    if (!button("检查书库").disabled) throw Error("连接失败仍可提交");
    button("断开").click();
    await until(() => button("连接"), "断开");
    await connect("y".repeat(32));
    for (const expected of ["样本任务中断", "共 0 项需核对", "仅展示 1 项样例"]) {
      await until(() => !button("检查书库").disabled, "等待连接");
      button("检查书库").click();
      await until(() => document.body.innerText.includes(expected), expected);
    }
    for (const text of ["无法检查 201", "样本/02", "先核对权限"]) {
      if (!document.body.innerText.includes(text)) throw Error(text);
    }
    document.body.dataset.result = "pass";
  } catch (error) {
    document.body.dataset.result = error.message;
  }
}

test("维护页拒绝错误凭据并展示中断、零异常、拒读与截断", async (t) => {
  const files = new Map(
    readdirSync("dist/assets").map((name) => [
      "/assets/" + name,
      readFileSync("dist/assets/" + name),
    ]),
  );
  const html = readFileSync("dist/index.html", "utf8").replace(
    "</body>",
    "<script type='module'>(" + exercise.toString() + ")()</script></body>",
  );
  const jobs = [];
  const operations = [];
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/version.json" || path === "/api/health") {
      const policy = JSON.parse(readFileSync("dist/version.json", "utf8"));
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify(
          path === "/version.json"
            ? policy
            : {
                code: 0,
                data: {
                  status: "ok",
                  version: policy.latestVersion,
                  minimumSupportedVersion: policy.minimumSupportedVersion,
                },
              },
        ),
      );
      return;
    }
    if (path === "/maintenance") {
      res.setHeader("content-type", "text/html;charset=utf-8");
      res.end(html);
      return;
    }
    if (files.has(path)) {
      res.setHeader("content-type", path.endsWith(".js") ? "text/javascript" : "text/css");
      res.end(files.get(path));
      return;
    }
    const api = "/api/admin/maintenance/jobs";
    if (!path.startsWith(api)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("content-type", "application/json");
    if (req.headers.authorization !== "Bearer " + "y".repeat(32)) {
      res.writeHead(401).end(JSON.stringify({ code: 1, message: "测试拒绝" }));
      return;
    }
    if (req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      operations.push(JSON.parse(body));
      const i = operations.length;
      const result = {
        images: 8,
        total: i === 2 ? 0 : 201,
        truncated: i === 3,
        groups: i === 2 ? [] : [{ kind: "无法检查", count: 201 }],
        items: i === 2 ? [] : [{ kind: "无法检查", file: "样本/02", advice: "先核对权限" }],
      };
      jobs.unshift({
        id: String(i),
        operation: "library-health",
        startedAt: new Date().toISOString(),
        status: i === 1 ? "interrupted" : "succeeded",
        message: i === 1 ? "样本任务中断" : null,
        result: i === 1 ? null : result,
      });
      res.writeHead(202);
    }
    res.end(
      JSON.stringify({
        code: 0,
        data:
          req.method === "POST"
            ? jobs[0]
            : path === api
              ? jobs
              : jobs.find((j) => path === api + "/" + j.id),
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const browser =
    process.env.CHROME_BIN ??
    (process.platform === "win32"
      ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
      : "google-chrome");
  const { stdout } = await promisify(execFile)(
    browser,
    [
      "--headless",
      "--disable-background-networking",
      "--no-first-run",
      "--virtual-time-budget=14000",
      "--dump-dom",
      "http://127.0.0.1:" + server.address().port + "/maintenance",
    ],
    { windowsHide: true, timeout: 30000 },
  );
  assert.equal(stdout.match(/data-result="([^"]+)"/)?.[1], "pass");
  assert.deepEqual(
    operations,
    Array.from({ length: 3 }, () => ({ operation: "library-health" })),
  );
});
