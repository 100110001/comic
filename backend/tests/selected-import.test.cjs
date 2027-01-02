const { test, after, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const base = fs.mkdtempSync(path.join(os.tmpdir(), "comic-selected-"));
const root = path.join(base, "books"),
  source = path.join(base, "downloads");
const file = path.join(base, "test.db");
fs.mkdirSync(root);
fs.mkdirSync(source);
mock.method(process, "loadEnvFile", () => {});
Object.assign(process.env, {
  COMIC_DB_PATH: file,
  COMIC_ROOT: root,
  COMIC_IMPORT_ROOTS: JSON.stringify([source]),
  COMIC_DB_READ_ONLY: "0",
  COMIC_MAINTENANCE_LOCK_DIR: base,
  COMIC_LOG_DIR: path.join(base, "logs"),
  COMIC_LIBRARY_ID: "lab",
  MAINTENANCE_TOKEN: "i".repeat(40),
});
delete process.env.COMIC_LEGACY_ROOT;
const { initializeStorage, closeStorage } = require("../dist/db/storage");
initializeStorage(file);
const db = new DatabaseSync(file);
const {
  previewImport,
  importSelected,
} = require("../dist/services/selected-import");
const { digest } = require("../dist/services/import-source");
const { maintenanceInput } = require("../dist/contracts/maintenance-input");
const {
  startMaintenance,
  getMaintenanceJob,
} = require("../dist/services/maintenance");
after(() => {
  db.close();
  closeStorage();
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 3 });
});
const location = { mode: "batch", trail: [digest(source)], offset: 0 };
function create(dir, content = "fixture") {
  const p = path.join(source, dir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
}
const book = (name) =>
  previewImport({
    ...location,
    mode: "book",
    trail: [...location.trail, digest(path.join(source, name))],
  });
const request = (p, items = p.items) => ({
  operation: "import-selected",
  mode: p.mode,
  trail: p.trail,
  offset: p.offset,
  selected: items.map(({ id, stamp }) => ({ id, stamp })),
});
const run = (p, items) => importSelected(request(p, items), () => {});
test("来源仅开放配置目录，拒绝路径、嵌套、链接及重放", async (t) => {
  const browse = { mode: "browse", trail: [], offset: 0 };
  const before = process.env.COMIC_IMPORT_ROOTS;
  try {
    delete process.env.COMIC_IMPORT_ROOTS;
    assert.equal((await previewImport(browse)).total, 0);
    process.env.COMIC_IMPORT_ROOTS = JSON.stringify([base]);
    await assert.rejects(
      previewImport({ ...browse, trail: [digest(base)] }),
      /重叠/,
    );
  } finally {
    process.env.COMIC_IMPORT_ROOTS = before;
  }
  const data = await previewImport(browse);
  assert.equal(data.folders[0].name, "downloads");
  assert.ok(!JSON.stringify(data).includes(base));
  assert.equal(
    maintenanceInput.safeParse({
      operation: "preview-import",
      ...browse,
      path: source,
    }).success,
    false,
  );
  await assert.rejects(
    previewImport({ ...location, trail: [digest("elsewhere")] }),
  );
  const link = path.join(source, "outside");
  fs.symlinkSync(root, link, process.platform === "win32" ? "junction" : "dir");
  try {
    await assert.rejects(
      previewImport({ ...location, trail: [digest(source), digest(link)] }),
    );
  } finally {
    fs.unlinkSync(link);
  }
  const original = create("变化/1.jpg");
  const p = await book("变化");
  fs.writeFileSync(original, "changed");
  await assert.rejects(run(p), /失效/);
  assert.ok(!fs.existsSync(path.join(root, "变化")));
  process.env.COMIC_DB_READ_ONLY = "1";
  try {
    await assert.rejects(run(p), /只读/);
  } finally {
    process.env.COMIC_DB_READ_ONLY = "0";
  }
});
test("只导入所选漫画，新章节重排保留 ID、进度、收藏与其他漫画的可见状态", async () => {
  db.prepare("INSERT INTO comics(title,source_root) VALUES(?,?)").run(
    "未选中的旧书",
    "library:lab",
  );
  const name = "[作者]漫 画 + 特典";
  const original = create(name + "/original/02/0001.jpg", "two");
  create("其他/1.jpg");
  const p = await previewImport(location);
  const chosen = p.items.find((i) => i.name === name);
  assert.equal(chosen.author, "作者");
  assert.equal(chosen.status, "new");
  const progress = [];
  const result = await importSelected(request(p, [chosen]), (stage, d) =>
    progress.push([stage, d.bytes]),
  );
  assert.equal(result.items[0].ok, true);
  assert.ok(progress.some(([s, b]) => s === "verify" && b === 3));
  assert.equal(fs.readFileSync(original, "utf8"), "two");
  assert.ok(!fs.existsSync(path.join(root, "其他")));
  const select = () =>
    db
      .prepare(
        "SELECT c.id AS book,ch.id AS chapter,i.id AS image,c.cover_path,ch.sort_order FROM comics c JOIN chapters ch ON c.id=ch.comic_id JOIN images i ON i.chapter_id=ch.id WHERE ch.title='02'",
      )
      .get();
  const old = select();
  db.prepare("INSERT INTO favorites(comic_id) VALUES(?)").run(old.book);
  db.prepare(
    "INSERT INTO reading_progress(comic_id,chapter_id,image_id) VALUES(?,?,?)",
  ).run(old.book, old.chapter, old.image);
  assert.equal((await book(name)).items[0].status, "same");
  await assert.rejects(run(p, [chosen]));
  create(name + "/original/01/0001.jpg", "one");
  const update = await book(name);
  assert.equal(update.items[0].status, "append");
  assert.equal(update.items[0].added, 1);
  assert.equal((await run(update)).items[0].ok, true);
  assert.deepEqual(
    { ...select() },
    {
      ...old,
      sort_order: 1,
      cover_path: "library:lab/" + name + "/original/01/0001.jpg",
    },
  );
  assert.equal(
    db
      .prepare(
        "SELECT image_id FROM reading_progress JOIN favorites USING(comic_id)",
      )
      .get().image_id,
    old.image,
  );
  assert.equal(
    db.prepare("SELECT deleted_at FROM comics WHERE title='未选中的旧书'").get()
      .deleted_at,
    null,
  );
  db.prepare("UPDATE comics SET deleted_at='yesterday' WHERE id=?").run(
    old.book,
  );
  const restore = await book(name);
  assert.equal(restore.items[0].status, "restore");
  assert.equal((await run(restore)).items[0].ok, true);
  assert.equal((await book(name)).items[0].status, "same");
  fs.writeFileSync(original, "xxx");
  const conflict = await book(name);
  assert.equal(conflict.items[0].status, "blocked");
  await assert.rejects(run(conflict));
  assert.equal(
    fs.readFileSync(path.join(root, name, "original/02/0001.jpg"), "utf8"),
    "two",
  );
});
test("旧布局只在副本中整理，复制校验失败不发布，入库中断后可以补录", async (t) => {
  const name = "散图测试";
  create(name + "/1.jpg");
  create(name + "/第二话/2.png");
  const p = await book(name);
  assert.ok(p.items[0].normalize);
  const copy = t.mock.method(fs, "copyFileSync", (_from, to) =>
    fs.writeFileSync(to, "bad"),
  );
  try {
    assert.equal((await run(p)).items[0].ok, false);
  } finally {
    copy.mock.restore();
  }
  assert.ok(!fs.existsSync(path.join(root, name)));
  assert.ok(!fs.readdirSync(root).some((n) => n.startsWith(".import-")));
  db.exec(
    "CREATE TRIGGER stop_book BEFORE INSERT ON comics BEGIN SELECT RAISE(ABORT,'test'); END",
  );
  try {
    assert.equal((await run(p)).items[0].ok, false);
  } finally {
    db.exec("DROP TRIGGER stop_book");
  }
  assert.ok(fs.existsSync(path.join(root, name, "original/默认/1.jpg")));
  assert.ok(!fs.existsSync(path.join(source, name, "original")));
  const retry = await book(name);
  assert.equal(retry.items[0].status, "index");
  assert.equal(retry.items[0].copyBytes, 0);
  assert.equal((await run(retry)).items[0].ok, true);
  assert.equal((await book(name)).items[0].status, "same");
  create("不完整/1.jpg", "");
  create("临时/1.jpg");
  create("临时/2.jpg.part");
  for (const n of ["不完整", "临时"])
    assert.equal((await book(n)).items[0].status, "blocked");
});
test("同批候选不能争用目标，整批预检不允许在前一本写入后才发现过期", async () => {
  create("[示例]同名/1.jpg");
  create("[示例] 同名/1.jpg");
  create("批量一/1.jpg");
  const later = create("批量二/1.jpg");
  const preview = await previewImport(location);
  const duplicates = preview.items.filter((i) => i.title === "同名");
  assert.equal(duplicates.length, 2);
  assert.ok(duplicates.every((i) => i.status === "blocked"));
  const selected = preview.items.filter((i) => i.title.startsWith("批量"));
  fs.writeFileSync(later, "different");
  await assert.rejects(run(preview, selected), /失效/);
  assert.ok(!fs.existsSync(path.join(root, "批量一")));
  const refreshed = await previewImport(location);
  const result = await run(
    refreshed,
    refreshed.items.filter((i) => i.title.startsWith("批量")),
  );
  assert.equal(result.items.length, 2);
  assert.ok(result.items.every((i) => i.ok));
});

test("来源逐层浏览，标准容器不作为漫画，跨页重名禁止批量选择", async (t) => {
  const folder = path.join(source, "多页");
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  create("多页/[作者] A/1.jpg");
  create("多页/[作者]A/1.jpg");
  for (let i = 1; i <= 39; i++) create("多页/0" + i + "/original/01/a.jpg");
  const trail = [digest(source), digest(folder)];
  const browse = await previewImport({ mode: "browse", trail, offset: 0 });
  assert.equal(browse.total, 41);
  assert.equal(browse.folders.length, 40);
  const one = [...trail, browse.folders[0].id];
  const sub = await previewImport({ mode: "browse", trail: one, offset: 0 });
  assert.equal(sub.folders.length, 0);
  const preview = await previewImport({ mode: "book", trail: one, offset: 0 });
  assert.deepEqual(preview.items[0].chapterNames, ["01"]);
  assert.equal(preview.items[0].status, "new");
  const page = await previewImport({ mode: "batch", trail, offset: 40 });
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].status, "blocked");
  await assert.rejects(
    previewImport({
      mode: "browse",
      trail: [
        ...one,
        digest(path.join(folder, browse.folders[0].name, "original")),
      ],
      offset: 0,
    }),
  );
});

test("分章发布中断后只补余下章节，已发布章节不覆盖", async (t) => {
  const dir = "分章中断";
  create(dir + "/01/1.jpg");
  assert.ok((await run(await book(dir))).items[0].ok);
  create(dir + "/02/1.jpg");
  create(dir + "/03/1.jpg");
  const rename = fs.renameSync;
  const fail = t.mock.method(fs, "renameSync", (from, to) => {
    if (path.basename(to) === "03") throw Error("模拟中断");
    return rename(from, to);
  });
  try {
    const interrupted = (await run(await book(dir))).items[0];
    assert.equal(interrupted.ok, false);
    assert.equal(interrupted.copied, 7);
  } finally {
    fail.mock.restore();
  }
  const target = path.join(root, dir, "original", "02", "1.jpg");
  const previous = fs.statSync(target, { bigint: true }).ino;
  const next = await book(dir);
  assert.deepEqual(next.items[0].chapterNames, ["03"]);
  assert.ok((await run(next)).items[0].ok);
  assert.equal(fs.statSync(target, { bigint: true }).ino, previous);
  assert.equal((await book(dir)).items[0].status, "same");
});

async function wait(job) {
  for (let i = 0; i < 300; i++) {
    const state = getMaintenanceJob(job.id);
    if (!["running", "finalizing"].includes(state.status)) return state;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw Error("维护任务未完成");
}
test("真实维护子进程绑定预览、校验选择、拒绝重复并完成缓存收尾", async () => {
  create("任务/01/1.jpg");
  const preview = await wait(
    startMaintenance({ operation: "preview-import", ...location }),
  );
  assert.equal(preview.status, "succeeded");
  const id = preview.result.items.find((i) => i.name === "任务").id;
  const input = {
    operation: "import-selected",
    confirmed: true,
    previewId: preview.id,
    selected: [id],
  };
  assert.throws(() => startMaintenance({ ...input, selected: [id, id] }));
  assert.throws(() =>
    startMaintenance({ ...input, selected: [digest("other")] }),
  );
  const job = await wait(startMaintenance(input));
  assert.equal(job.status, "succeeded");
  assert.equal(job.mainCache, "invalidated");
  assert.equal(job.progress.current, 1);
  assert.equal(job.result.items[0].ok, true);
});

test("部分导入按逐本结果统计，失败后仍完成缓存收尾并释放维护槽位", async () => {
  const names = ["批次成功", "批次失败"];
  for (const name of names) create(name + "/01/1.jpg");
  const preview = await wait(
    startMaintenance({ operation: "preview-import", ...location }),
  );
  const selected = names.map((name) => preview.result.items.find((i) => i.name === name).id);
  db.exec("CREATE TRIGGER reject_one BEFORE INSERT ON comics WHEN NEW.title='批次失败' BEGIN SELECT RAISE(ABORT,'模拟写入失败'); END");
  try {
    const started = startMaintenance({
      operation: "import-selected",
      confirmed: true,
      previewId: preview.id,
      selected,
    });
    assert.equal(started.stage, "starting");
    assert.equal(started.counts, null);
    assert.throws(() => startMaintenance({operation: "library-health"}));
    const done = await wait(started);
    assert.equal(done.status, "failed");
    assert.deepEqual(done.counts, { succeeded: 1, failed: 1 });
    assert.deepEqual(done.result.items.map((item) => item.ok), [true, false]);
    assert.equal(done.mainCache, "invalidated");
    assert.equal((await wait(startMaintenance({operation: "library-health"}))).status, "succeeded");
  } finally {
    db.exec("DROP TRIGGER reject_one");
  }
});

test("导入受维护鉴权保护，旧管理端保持原任务类型", async () => {
  const { Hono } = require("hono");
  const app = new Hono();
  app.use(require("../dist/middleware/reading-progress-json").parseBody);
  app.route("/admin", require("../dist/routes/maintenance").maintenanceRouter);
  const headers = {
    "content-type": "application/json",
    authorization: "Bearer " + process.env.MAINTENANCE_TOKEN,
  };
  const body = {
    operation: "preview-import",
    trail: [],
    mode: "browse",
    offset: 0,
  };
  const submit = (params, extra = {}) =>
    app.request("/admin/jobs", {
      method: "POST",
      headers: { ...headers, ...extra },
      body: JSON.stringify(params),
    });
  assert.equal((await submit(body, { authorization: "" })).status, 401);
  assert.equal(
    (await submit(body, { origin: "https://foreign.invalid" })).status,
    403,
  );
  assert.equal((await submit({ ...body, path: "other" })).status, 400);
  assert.equal(
    (
      await submit({
        operation: "import-selected",
        previewId: require("node:crypto").randomUUID(),
        selected: [digest("a")],
      })
    ).status,
    400,
  );
  process.env.COMIC_DB_READ_ONLY = "1";
  try {
    assert.equal((await submit(body)).status, 503);
    assert.equal((await submit({operation:"clear-cache",confirmed:true})).status,503);
  } finally {
    process.env.COMIC_DB_READ_ONLY = "0";
  }
  const created = await submit(body);
  assert.equal(created.status, 202);
  const id = (await created.json()).data.id;
  for (let i = 0; i < 300 && getMaintenanceJob(id).status === "running"; i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(getMaintenanceJob(id).status, "succeeded");
  const legacy = await app.request("/admin/jobs", { headers });
  const list = await app.request("/admin/jobs?imports=1", { headers });
  assert.equal(legacy.status, 200);
  const legacyJobs = (await legacy.json()).data;
  assert.equal(list.headers.get("Cache-Control"), "no-store");
  const jobs = (await list.json()).data;
  assert.deepEqual(legacyJobs, jobs.filter((j) => !["preview-import", "import-selected"].includes(j.operation)));
  assert.ok(jobs.some((j) => j.operation === "preview-import" && j.id === id));
  assert.ok(jobs.every((j) => !("result" in j)));
});

test("本机桌面选择独立授权，只能对本次选择预览和确认导入", async (t) => {
  const { Hono } = require("hono");
  const { desktopPicker } = require("../dist/services/import-picker");
  const chosen = path.join(source, "手选 [目录] + 作品");
  const original = create("手选 [目录] + 作品/01/1.jpg");
  let selected = null;
  const dialog = t.mock.method(desktopPicker, "choose", async () => selected);
  const app = new Hono();
  app.use(require("../dist/middleware/reading-progress-json").parseBody);
  app.route("/admin", require("../dist/routes/maintenance").maintenanceRouter);
  const origin = "http://localhost:5173";
  const env = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
  const headers = {
    origin,
    host: "localhost:5173",
    "sec-fetch-site": "same-origin",
  };
  const pick = (extra = {}, body, bindings = env) =>
    app.request(
      origin + "/admin/pick",
      { method: "POST", headers: { ...headers, ...extra }, body },
      bindings,
    );
  const saved = {
    MAINTENANCE_TOKEN: process.env.MAINTENANCE_TOKEN,
    COMIC_IMPORT_ROOTS: process.env.COMIC_IMPORT_ROOTS,
    COMIC_DB_READ_ONLY: "0",
  };
  t.after(() => Object.assign(process.env, saved));
  assert.equal((await pick()).status, 401);
  assert.equal(
    (await pick({ authorization: "Bearer " + saved.MAINTENANCE_TOKEN })).status,
    200,
  );
  delete process.env.MAINTENANCE_TOKEN;
  process.env.COMIC_IMPORT_ROOTS = "[]";
  process.env.COMIC_DB_READ_ONLY = "1";
  assert.equal((await pick()).status, 503);
  process.env.COMIC_DB_READ_ONLY = "0";
  assert.equal((await pick({ origin: "https://foreign.invalid" })).status, 403);
  assert.equal((await pick({ "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await pick({ "x-forwarded-for": "127.0.0.1" })).status, 403);
  assert.equal(
    (
      await pick({}, undefined, {
        incoming: { socket: { remoteAddress: "192.0.2.1" } },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await pick(
        { "content-type": "application/json" },
        JSON.stringify({ path: source }),
      )
    ).status,
    400,
  );
  assert.equal(dialog.mock.callCount(), 1);
  assert.equal((await (await pick()).json()).data, null);
  selected = path.parse(chosen).root;
  assert.equal((await pick()).status, 409);
  selected = chosen;
  const response = await pick();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { data } = await response.json();
  assert.deepEqual(Object.keys(data).sort(), ["rootId", "session"]);
  assert.equal(data.rootId, digest(chosen));
  const job = (body, suffix = "") =>
    app.request(
      origin + "/admin/jobs" + suffix,
      {
        method: body ? "POST" : "GET",
        headers: {
          ...headers,
          authorization: "Bearer " + data.session,
          "content-type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      },
      env,
    );
  const other =
    require("../dist/services/maintenance").listMaintenanceJobs()[0]?.id ??
    require("node:crypto").randomUUID();
  assert.equal((await job(undefined, "/" + other)).status, 404);
  assert.deepEqual(
    (await (await job(undefined, "?imports=1")).json()).data,
    [],
  );
  assert.equal(
    (await job({ operation: "fix-chapter-order", confirmed: true })).status,
    403,
  );
  assert.equal((await job({ operation: "library-health" })).status, 403);
  const scan = {
    operation: "preview-import",
    trail: [data.rootId],
    mode: "book",
    offset: 0,
  };
  assert.equal((await job({ ...scan, trail: [] })).status, 403);
  assert.equal((await job({ ...scan, trail: location.trail })).status, 403);
  assert.equal((await job({ ...scan, manualRoot: source })).status, 400);
  async function runJob(body) {
    const res = await job(body);
    assert.equal(res.status, 202);
    const task = await wait((await res.json()).data);
    assert.equal(task.status, "succeeded", task.message);
    assert.equal((await job(undefined, "/" + task.id)).status, 200);
    return task;
  }
  const browse = await runJob({ ...scan, mode: "browse" });
  assert.equal(browse.result.label, path.basename(chosen));
  const preview = await runJob(scan);
  const confirm = {
    operation: "import-selected",
    selected: [preview.result.items[0].id],
    previewId: preview.id,
    confirmed: true,
  };
  assert.equal((await job({ ...confirm, previewId: other })).status, 403);
  assert.equal((await job({ ...confirm, confirmed: false })).status, 400);
  const destination = path.join(
    root,
    path.basename(chosen),
    "original",
    "01",
    "1.jpg",
  );
  assert.equal(fs.existsSync(destination), false);
  const done = await runJob(confirm);
  assert.deepEqual(done.counts, { succeeded: 1, failed: 0 });
  const summaries = (await (await job(undefined, "?imports=1")).json()).data;
  const summary = summaries.find((item) => item.id === done.id);
  assert.deepEqual(summary.counts, done.counts);
  assert.equal("result" in summary, false);
  assert.equal(preview.counts, null);
  assert.deepEqual(fs.readFileSync(destination), fs.readFileSync(original));
  assert.equal(process.env.COMIC_IMPORT_ROOTS, "[]");
  await pick();
  assert.equal((await job(scan)).status, 401);
});

test("清理需确认，只更新一次持久代际，旧查询回填无效，看板显示最近结果",async()=>{
  const c=require("../dist/db/cache");
  const dashboard=require("../dist/services/dashboard");
  const generation=()=>db.prepare("SELECT generation FROM library_state WHERE id=1").get().generation;
  const before=generation();
  const input={operation:"clear-cache",confirmed:true};
  assert.equal(maintenanceInput.safeParse({...input,confirmed:false}).success,false);
  assert.equal(maintenanceInput.safeParse({...input,script:"anything"}).success,false);
  const old=await c.cacheGet("fixture");
  await c.cacheSet("fixture",1,old.generation);
  assert.equal((await c.cacheGet("fixture")).value,1);
  await dashboard.infrastructureSnapshot();
  const task=startMaintenance(input);
  assert.equal(c.cacheAvailability().api,"paused");
  const done=await wait(task);
  assert.equal(done.status,"succeeded",done.message);
  assert.equal(done.mainCache,"invalidated");
  assert.equal(generation(),before+1);
  assert.equal(c.cacheUsage().entries,0);
  assert.deepEqual((await dashboard.infrastructureSnapshot()).cache.lastClear,{at:done.completedAt,status:"cleared"});
  await c.cacheSet("fixture",2,old.generation);
  const fresh=await c.cacheGet("fixture");
  assert.equal(fresh.value,null);
  await c.cacheSet("fixture",3,fresh.generation);
  assert.equal((await c.cacheGet("fixture")).value,3);
});

test("后台快照发布遇到空间不足可重试，下载须鉴权并校验指纹", async (t) => {
  const { Hono } = require("hono");
  const app = new Hono();
  app.route("/admin", require("../dist/routes/maintenance").maintenanceRouter);
  const headers = { authorization: "Bearer " + process.env.MAINTENANCE_TOKEN };
  const { databaseTask } = require("../dist/services/database/snapshots");
  const command = { action: "backup", confirmed: true };
  const link = t.mock.method(fs, "linkSync", () => {
    throw Object.assign(new Error("模拟空间不足"), { code: "ENOSPC" });
  });
  try {
    await assert.rejects(databaseTask(command), { code: "ENOSPC" });
  } finally {
    link.mock.restore();
  }
  assert.equal((await databaseTask({ action: "list", page: 1 })).total, 0);
  const done = await wait(startMaintenance({ operation: "database", command }));
  assert.equal(done.status, "succeeded", done.message);
  const snap = done.result.files[0];
  const url = "/admin/backups/" + snap.id + "?stamp=" + snap.stamp;
  assert.equal((await app.request(url)).status, 401);
  assert.equal((await app.request(url + "&path=other", { headers })).status, 400);
  const response = await app.request(url, { headers });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.arrayBuffer()).byteLength, snap.bytes);
});
