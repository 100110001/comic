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
    await press("断开");
    const nav = (p) => document.querySelector('nav a[href="' + p + '"]').click();
    nav("/library");
    await until(() => button("测试书"), "漫画列表");
    await press("网格");
    await until(() => document.querySelector(".library-grid button"), "网格");
    document.querySelector(".library-grid button").click();
    await until(() => document.body.innerText.includes("第一话"), "章节详情");
    document.querySelector('[data-slot="dialog-content"] button.absolute').click();
    nav("/import");
    const file = new File(["sample"], "001.jpg", { type: "image/jpeg" });
    const dir = (name, children) => ({
      name,
      kind: "directory",
      async *values() {
        yield* children;
      },
    });
    window.showDirectoryPicker = async () =>
      dir("测试书", [
        dir("original", [
          dir("第一话", [{ name: "001.jpg", kind: "file", getFile: async () => file }]),
          dir("冲突", [{ name: "001.jpg", kind: "file", getFile: async () => file }]),
        ]),
      ]);
    window.confirm = () => false;
    await press("选择目录");
    await until(() => document.body.innerText.includes("冲突 · 跳过"), "识别差异");
    if (document.querySelector('[aria-label="选择 冲突"]').getAttribute("aria-checked") !== "false")
      throw Error("冲突默认勾选");
    const panels = ["books", "chapters", "tasks", "backups"].map((id) =>
      document.getElementById(id),
    );
    if (
      panels.some((p) => !p) ||
      document.querySelector('nav a[href="/tasks"],nav a[href="/backups"]')
    )
      throw Error("工作台没有合并");
    const [books, chapters, tasks, backups] = panels.map((p) => p.getBoundingClientRect());
    if (document.documentElement.scrollWidth > innerWidth) throw Error("导入页横向溢出");
    if (innerWidth >= 1140) {
      if (!(
        books.right <= chapters.left &&
        chapters.right <= tasks.left &&
        tasks.bottom <= backups.top &&
        tasks.left === backups.left &&
        backups.bottom <= innerHeight &&
        document.querySelector(".import-submit").getBoundingClientRect().bottom <= innerHeight
      ))
        throw Error("三列布局");
    } else if (!(
      books.bottom <= chapters.top &&
      chapters.bottom <= tasks.top &&
      tasks.bottom <= backups.top
    ))
      throw Error("窄屏工作台顺序");
    await press("确认加入队列");
    window.confirm = () => true;
    await press("确认加入队列");
    await until(() => document.querySelector("#tasks")?.innerText.includes("已入库"), "同页上传");
    if (!button("选择目录") || !document.getElementById("backups"))
      throw Error("提交后应可继续选目录");
    document.querySelector('#tasks button[aria-haspopup="dialog"]').click();
    await until(() => document.body.innerText.includes("章节明细"), "查看任务详情");
    document.querySelector('[data-slot="dialog-content"] button.absolute').click();
    await until(() => !document.querySelector('[data-slot="dialog-content"]'), "关闭任务抽屉");
    nav("/library");
    await until(() => document.querySelector(".library-grid button"), "返回漫画列表");
    for (const [path, id] of [
      ["/tasks", "tasks"],
      ["/backups.html", "backups"],
    ]) {
      window.history.pushState({}, "", path + "?test=1");
      window.dispatchEvent(new PopStateEvent("popstate"));
      await until(
        () =>
          location.pathname === "/import" &&
          location.hash === "#" + id &&
          location.search === "?test=1" &&
          document.activeElement?.id === id,
        "旧入口 " + path,
      );
    }
    document.body.dataset.result = "pass";
  } catch (error) {
    document.body.dataset.result = error.message;
  }
}

test("维护授权、健康检查、漫画列表、浏览器目录扫描、冲突默认跳过及三列导入工作台", async (t) => {
  for (const size of ["1440,900", "1280,720", "390,844"]) {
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
    const transfers = [];
    let uploads = 0;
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
      const ok = (data, extra = {}) => res.end(JSON.stringify({ code: 0, data, ...extra }));
      res.setHeader("content-type", "application/json");
      const book = {
        id: 1,
        title: "测试书",
        author: "甲",
        chapterCount: 1,
        imageCount: 1,
        chapters: [{ id: 1, title: "第一话", imageCount: 1 }],
      };
      if (path === "/api/comics") return ok([book], { total: 1 });
      if (path === "/api/comics/1") return ok(book);
      if (path === "/api/admin/maintenance/workspace") {
        let body = "";
        for await (const chunk of req) body += chunk;
        const input = JSON.parse(body);
        if (input.action === "inspect")
          return ok({ disk: [{ name: "冲突", stamp: "a".repeat(64), files: [] }] });
        if (input.action === "enqueue") {
          assert.deepEqual(
            input.plan.chapters.map((c) => c.name),
            ["第一话"],
          );
          transfers.push({
            id: "q",
            createdAt: new Date().toISOString(),
            name: "测试书",
            status: "upload",
            received: 0,
            count: 1,
            bytes: 6,
            verified: 0,
            uploaded: 0,
            chapters: 1,
          });
          return ok({ job: transfers[0] });
        }
        return ok({ jobs: transfers, backups: [] });
      }
      if (path === "/api/admin/maintenance/uploads/q/0") {
        uploads++;
        Object.assign(transfers[0], {
          status: "completed",
          message: "已入库",
          received: 1,
          uploaded: 6,
          verified: 6,
        });
        return ok(transfers[0]);
      }
      if (!path.startsWith(api)) return res.writeHead(404).end();
      if (req.headers.authorization !== "Bearer " + "y".repeat(32)) {
        res.writeHead(401).end(JSON.stringify({ code: 1, message: "测试拒绝" }));
        return;
      }
      if (req.method === "POST") {
        let body = "";
        for await (const chunk of req) body += chunk;
        operations.push(JSON.parse(body));
        const i = operations.length;
        const op = operations.at(-1);
        const result = {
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
        "--window-size=" + size,
        "--user-data-dir=" + profile,
        "--disable-background-networking",
        "--no-first-run",
        "--virtual-time-budget=22000",
        "--dump-dom",
        "http://127.0.0.1:" + server.address().port + "/maintenance",
      ],
      { windowsHide: true, timeout: 30000 },
    );
    assert.equal(
      stdout.match(/data-result="([^"]+)"/)?.[1],
      "pass",
      stdout.slice(0, 600) + stdout.slice(-700),
    );
    assert.equal(uploads, 1);
    assert.equal(transfers.length, 1);
    assert.deepEqual(
      operations,
      Array.from({ length: 3 }, () => ({ operation: "library-health" })),
    );
  }
});
