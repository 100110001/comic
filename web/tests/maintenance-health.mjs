// 先执行 pnpm run build。用本机 Chrome 检查构建产物，所有 API 均为进程内样本。
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { test } from "node:test";
import { promisify } from "node:util";

async function exercise() {
  const button = (name) =>
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent.trim() === name);
  async function until(check, step) {
    for (let i = 0; i < 180; i++) {
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw Error(step);
  }
  try {
    await until(() => button("检查书库"), "加载页面");
    document.querySelector(".maintenance-tools summary").click();
    if (!button("检查书库").disabled) throw Error("未授权可提交");
    await press("选择目录");
    await until(() => document.body.innerText.includes("已取消选择"), "取消系统选择");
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
    if (!button("连接") || button("断开")) throw Error("401 后没有退出无效连接");
    await connect("y".repeat(32));
    for (const expected of ["样本任务中断", "共 0 项需核对", "仅展示 1 项样例"]) {
      await until(() => !button("检查书库").disabled, "等待连接");
      button("检查书库").click();
      await until(() => document.body.innerText.includes(expected), expected);
    }
    for (const text of ["无法检查 201", "样本/02", "先核对权限"]) {
      if (!document.body.innerText.includes(text)) throw Error(text);
    }
    async function press(label) {
      await until(() => button(label) && !button(label).disabled, label);
      button(label).click();
    }
    await press("预设目录");
    await until(() => button("下载样本"), "预设目录可用");
    await press("断开");
    await until(() => button("连接"), "断开维护凭据");
    await press("选择目录");
    await press("批量扫描子目录");
    if (!button("检查书库").disabled || !button("预览缺失漫画").disabled)
      throw Error("本机导入开放了其他维护权限");
    await until(() => button("导入选中漫画"), "展示预览");
    if (!button("导入选中漫画").disabled) throw Error("未选中仍可提交");
    if (!document.querySelector('[aria-label="选择 冲突"]').disabled) throw Error("允许覆盖冲突");
    document.querySelector('[aria-label="选择 样本"]').click();
    await press("导入选中漫画");
    await press("取消");
    await until(() => !button("确认执行"), "取消确认");
    await press("导入选中漫画");
    await press("确认执行");
    await until(() => document.body.innerText.includes("成功 1 本"), "导入结果");
    if (!button("扫描上次目录")) throw Error("没有记录扫描来源");
    const pref = JSON.parse(localStorage.getItem("comic.import.source.v1"));
    if (pref.mode !== "batch" || pref.trail[0] !== "a".repeat(64) || Object.keys(pref).length !== 3)
      throw Error("目录偏好保存错误");
    await press("扫描上次目录");
    await until(() => button("导入选中漫画"), "再次扫描");
    if (!document.body.innerText.includes("第一话")) throw Error("章节预览缺失");

    // 模拟导入刚开始后服务重启，原授权在下一次列表轮询时失效。
    document.querySelector('[aria-label="选择 样本"]').click();
    await press("导入选中漫画");
    await press("确认执行");
    await until(() => document.body.innerText.includes("正在执行：启动"), "显示运行中任务");
    await until(() => document.body.innerText.includes("无法确认上次任务结果"), "授权过期提示");
    if (document.getElementById("job-result") || button("选择目录").disabled || button("确认执行"))
      throw Error("授权失效后仍保留旧任务或阻塞选择");
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await press("选择目录");
    await until(
      () => button("批量扫描子目录") && !button("批量扫描子目录").disabled,
      "重新选择成功",
    );
    document.body.dataset.result = "pass";
  } catch (error) {
    document.body.dataset.result = error.message;
  }
}

test("维护页授权、健康检查、选择来源、排除冲突、取消及确认导入", async (t) => {
  const files = new Map(
    readdirSync("dist/assets").map((name) => [
      "/assets/" + name,
      readFileSync("dist/assets/" + name),
    ]),
  );
  const html = readFileSync("dist/index.html", "utf8").replace(
    "</body>",
    // Chrome 的虚拟时钟不保证触发 CSS 动画结束事件，禁用测试页弹窗进出动画。
    "<style>[data-slot^=dialog-]{animation:none!important}</style><script type='module'>(" +
      exercise.toString() +
      ")()</script></body>",
  );
  const jobs = [];
  const operations = [];
  let picks = 0;
  let expiredRequests = 0;
  const session = (n) => "local-import-" + String(n).repeat(64);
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
    if (
      path === "/api/admin/maintenance/pick" &&
      req.method === "POST" &&
      !req.headers.authorization
    ) {
      res.setHeader("content-type", "application/json");
      picks++;
      if (picks === 3) jobs.length = 0;
      res.end(
        JSON.stringify({
          code: 0,
          data: picks === 1 ? null : { session: session(picks), rootId: "a".repeat(64) },
        }),
      );
      return;
    }
    if (!path.startsWith(api)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("content-type", "application/json");
    if (operations.length >= 9 && req.headers.authorization === "Bearer " + session(2)) {
      expiredRequests++;
      res.writeHead(401).end(JSON.stringify({ code: 1, message: "旧授权无效" }));
      return;
    }
    if (req.headers.authorization !== "Bearer " + (picks >= 2 ? session(picks) : "y".repeat(32))) {
      res.writeHead(401).end(JSON.stringify({ code: 1, message: "测试拒绝" }));
      return;
    }
    if (req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      operations.push(JSON.parse(body));
      const i = operations.length;
      const op = operations.at(-1);
      const sample = {
        id: "b".repeat(64),
        name: "样本",
        status: "new",
        chapters: 1,
        images: 1,
        added: 1,
        chapterNames: ["第一话"],
        bytes: 12,
        copyBytes: 12,
      };
      const result =
        op.operation === "preview-import"
          ? {
              ...op,
              label: op.trail.length ? "下载样本" : "导入来源",
              total: op.mode === "browse" ? 1 : 2,
              folders:
                op.mode === "browse"
                  ? [{ id: "a".repeat(64), name: op.trail.length ? "样本" : "下载样本" }]
                  : [],
              items:
                op.mode === "browse"
                  ? []
                  : [
                      sample,
                      {
                        ...sample,
                        id: "c".repeat(64),
                        name: "冲突",
                        status: "blocked",
                        reason: "章节冲突",
                      },
                    ],
            }
          : op.operation === "import-selected"
            ? {
                mode: "batch",
                trail: ["a".repeat(64)],
                offset: 0,
                items: [{ name: "样本", ok: true, copied: 12, reason: "" }],
              }
            : {
                images: 8,
                total: i === 2 ? 0 : 201,
                truncated: i === 3,
                groups: i === 2 ? [] : [{ kind: "无法检查", count: 201 }],
                items: i === 2 ? [] : [{ kind: "无法检查", file: "样本/02", advice: "先核对权限" }],
              };
      jobs.unshift({
        id: String(i),
        operation: op.operation,
        startedAt: new Date().toISOString(),
        status: i === 1 ? "interrupted" : i === 9 ? "running" : "succeeded",
        stage: i === 9 ? "starting" : undefined,
        message: i === 1 ? "样本任务中断" : null,
        result: i === 1 || i === 9 ? null : result,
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
  const profile = mkdtempSync(join(tmpdir(), "comic-web-test-"));
  t.after(() => rmSync(profile, { recursive: true, force: true, maxRetries: 4 }));
  const { stdout } = await promisify(execFile)(
    browser,
    [
      "--headless",
      "--user-data-dir=" + profile,
      "--disable-background-networking",
      "--no-first-run",
      "--virtual-time-budget=22000",
      "--dump-dom",
      "http://127.0.0.1:" + server.address().port + "/maintenance",
    ],
    { windowsHide: true, timeout: 30000 },
  );
  assert.equal(stdout.match(/data-result="([^"]+)"/)?.[1], "pass");
  assert.equal(picks, 3);
  assert.equal(expiredRequests, 1, "401 后不应再使用失效授权轮询");
  assert.deepEqual(operations, [
    ...Array.from({ length: 3 }, () => ({ operation: "library-health" })),
    { operation: "preview-import", mode: "browse", trail: [], offset: 0 },
    { operation: "preview-import", mode: "browse", trail: ["a".repeat(64)], offset: 0 },
    { operation: "preview-import", mode: "batch", trail: ["a".repeat(64)], offset: 0 },
    { operation: "import-selected", previewId: "6", selected: ["b".repeat(64)], confirmed: true },
    { operation: "preview-import", mode: "batch", trail: ["a".repeat(64)], offset: 0 },
    { operation: "import-selected", previewId: "8", selected: ["b".repeat(64)], confirmed: true },
    { operation: "preview-import", mode: "browse", trail: ["a".repeat(64)], offset: 0 },
  ]);
});
