const { test, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
// 入口导入配置时不读取开发机的 .env。
mock.method(process, "loadEnvFile", () => {});
const { auditLibrary } = require("../dist/services/maintenance/library-health");
const { LibraryPaths } = require("../dist/utils/library-paths");
test("只读核对嵌套目录、空章节、跳号、缺失、截断与无法检查", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "comic-audit-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "Book", "original", "Ch", "嵌套");
  fs.mkdirSync(dir, { recursive: true });
  for (const i of [1, 3, ...Array.from({ length: 210 }, (_, i) => i + 4)])
    fs.writeFileSync(path.join(dir, i + ".jpg"), "");
  const library = new LibraryPaths(root);
  const rows = [null, path.join(root, "Book", "original", "Ch", "missing.jpg")].map(
    (file, i) => ({
      title: "Book",
      name: "Ch",
      source: root,
      path: file,
      chapter: i,
    }),
  );
  const result = auditLibrary(library, rows);
  assert.equal(result.truncated, true);
  assert.equal(result.items.length, 200);
  assert.equal(result.images, 212);
  assert.equal(fs.readdirSync(dir).length, 212);
  assert.deepEqual(
    Object.fromEntries(result.groups.map((x) => [x.kind, x.count])),
    { 异常目录: 213, 疑似缺页: 1, 空章节: 1, 未入库图片: 212, 失效索引: 1 },
  );
  const real = fs.readdirSync;
  t.mock.method(fs, "readdirSync", function (file, ...args) {
    if (file === path.dirname(dir)) throw Error("不可读");
    return real(file, ...args);
  });
  const partial = auditLibrary(library, rows);
  assert(partial.groups.some((x) => x.kind === "无法检查"));
  assert(!partial.groups.some((x) => x.kind === "失效索引"));
});
test("只读检查保留磁盘空章，与同路径空索引去重，新增图片后恢复", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "empty-chapter-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "[作者] 作品", "original", "第2话");
  fs.mkdirSync(dir, { recursive: true });
  const lib = new LibraryPaths(root);
  const row = {
    title: "作品",
    name: "第2话",
    source: root,
    cover: path.join(root, "[作者] 作品", "original", "第2话", "1.jpg"),
    chapter: 2,
    path: null,
  };
  assert.equal(auditLibrary(lib, []).total, 1);
  assert.deepEqual(auditLibrary(lib, [row]).groups, [
    { kind: "空章节", count: 1 },
  ]);
  const file = path.join(dir, "001.jpg");
  fs.writeFileSync(file, "test");
  assert.equal(auditLibrary(lib, [{ ...row, path: file }]).total, 0);
  fs.mkdirSync(path.join(root, "[作者]作品"));
  assert(
    auditLibrary(lib, [{ ...row, path: file }]).groups.some(
      (g) => g.kind === "疑似重复",
    ),
  );
});

test("健康检查复用维护授权，拒绝并发，识别子进程中断和零异常结果", async (t) => {
  const { Hono } = require("hono"),
    cp = require("node:child_process"),
    { EventEmitter } = require("node:events"),
    assert = require("node:assert/strict");
  process.env.MAINTENANCE_TOKEN = "t".repeat(40);
  delete process.env.COMIC_DB_READ_ONLY;
  const previousWatch = process.env.WATCH_REPORT_DEPENDENCIES;
  process.env.WATCH_REPORT_DEPENDENCIES = "1";
  t.after(() => {
    if (previousWatch === undefined) delete process.env.WATCH_REPORT_DEPENDENCIES;
    else process.env.WATCH_REPORT_DEPENDENCIES = previousWatch;
  });
  let child;
  t.mock.method(cp, "fork", (_worker, _args, options) => {
    assert.equal(options.env.WATCH_REPORT_DEPENDENCIES, undefined);
    assert.equal(process.env.WATCH_REPORT_DEPENDENCIES, "1");
    child = new EventEmitter();
    child.send = (input, done) => {
      assert.deepEqual(input, { operation: "library-health" });
      done(null);
    };
    child.kill = () => {};
    return child;
  });
  require("node:module").syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    require("node:module").syncBuiltinESMExports();
  });
  const { maintenanceRouter } = require("../dist/routes/maintenance");
  const app = new Hono();
  app.use(require("../dist/middleware/reading-progress-json").parseBody);
  app.route("/test", maintenanceRouter);
  const server = require("@hono/node-server").serve({
    fetch: app.fetch,
    port: 0,
    hostname: "127.0.0.1",
    overrideGlobalObjects: false,
  });
  await require("node:events").once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/test/jobs",
    auth = { authorization: "Bearer " + process.env.MAINTENANCE_TOKEN };
  const start = (headers) =>
    fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ operation: "library-health" }),
    });
  try {
    assert.equal((await start({})).status, 401);
    assert.equal(
      (await start({ ...auth, origin: "https://wrong.invalid" })).status,
      403,
    );

    for (const ok of [false, true]) {
      const r = await start(auth);
      assert.equal(r.status, 202);
      const { data } = await r.json();
      assert.equal((await start(auth)).status, 409);
      if (ok)
        child.emit("message", {
          type: "result",
          ok: true,
          data: {
            readOnly: true,
            images: 7,
            total: 0,
            truncated: false,
            groups: [],
            items: [],
          },
        });
      child.emit("close", ok ? 0 : 1);
      const job = (
        await (await fetch(url + "/" + data.id, { headers: auth })).json()
      ).data;
      if (ok) assert.equal(job.result.total, 0);
      assert.equal(job.status, ok ? "succeeded" : "interrupted");
    }
  } finally {
    server.close();
  }
});
