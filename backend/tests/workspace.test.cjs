const { test, after, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmpdir } = require("node:os");
const { createHash } = require("node:crypto");
const { setTimeout: wait } = require("node:timers/promises");
const base = fs.mkdtempSync(path.join(tmpdir(), "comic-queue-"));
const root = path.join(base, "library"),
  dbfile = path.join(base, "test.db");
fs.mkdirSync(root);
mock.method(process, "loadEnvFile", () => {});
Object.assign(process.env, {
  COMIC_DB_PATH: dbfile,
  COMIC_ROOT: root,
  COMIC_LIBRARY_ID: "queueTest",
  COMIC_DB_READ_ONLY: "0",
  COMIC_MAINTENANCE_LOCK_DIR: base,
  COMIC_LOG_DIR: path.join(base, "logs"),
  MAINTENANCE_TOKEN: "q".repeat(40),
});
delete process.env.COMIC_LEGACY_ROOT;
const {
  initializeStorage,
  getStorage,
  closeStorage,
} = require("../dist/db/storage");
initializeStorage(dbfile);
const { app } = require("../dist/app");
const { workspace, acceptFile } = require("../dist/services/workspace");
const { stopMaintenance } = require("../dist/services/maintenance");
after(async () => {
  await stopMaintenance();
  closeStorage();
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 3 });
});
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const image = (n) => Buffer.concat([png, Buffer.from(String(n))]);
const page = (n) => ({
  name: n + ".png",
  sha: createHash("sha256").update(image(n)).digest("hex"),
  bytes: image(n).length,
});
const plan = (name, n, replace = null) => ({
  name,
  move: false,
  chapters: [{ name: "01", files: [page(n)], replace }],
});
const submit = async (plan) =>
  (await workspace({ action: "enqueue", confirmed: true, plan })).job;
async function done(id, status = "completed") {
  for (let i = 0; i < 250; i++) {
    const j = (await workspace({ action: "state" })).jobs.find(
      (j) => j.id === id,
    );
    if (["paused", "failed", "completed", "cancelled"].includes(j.status)) {
      assert.equal(j.status, status, j.message);
      return j;
    }
    await wait(40);
  }
  assert.fail("任务超时");
}
async function post(input, path = "/workspace", auth = true) {
  return app.request("/api/admin/maintenance" + path, {
    method: "POST",
    headers: {
      "X-Comic-Version": require("../package.json").version,
      "X-Comic-Minimum-Version":
        require("../package.json").minimumSupportedVersion,
      "content-type": Buffer.isBuffer(input)
        ? "application/octet-stream"
        : "application/json",
      ...(auth
        ? { Authorization: "Bearer " + process.env.MAINTENANCE_TOKEN }
        : {}),
    },
    body: Buffer.isBuffer(input) ? input : JSON.stringify(input),
  });
}
test("鉴权、只读、路径与上传顺序保护", async () => {
  assert.equal(
    (await post({ action: "state" }, "/workspace", false)).status,
    401,
  );
  process.env.COMIC_DB_READ_ONLY = "1";
  assert.equal((await post({ action: "state" })).status, 503);
  process.env.COMIC_DB_READ_ONLY = "0";
  assert.equal(
    (await post({ action: "enqueue", confirmed: true, plan: plan("../x", 1) }))
      .status,
    409,
  );
  const r = await post({
    action: "enqueue",
    confirmed: true,
    plan: plan("起点", 1),
  });
  assert.equal(r.status, 200, await r.clone().text());
  const {
    data: { job },
  } = await r.json();
  assert.equal((await post(image(1), "/uploads/" + job.id + "/1")).status, 409);
  assert.equal((await post(image(1), "/uploads/" + job.id + "/0")).status, 200);
  await done(job.id);
});
test("顺序、暂停、续传、普通失败继续，旧预览不能覆盖新章节", async () => {
  const a = await submit(plan("第一本", 1)),
    b = await submit(plan("第二本", 2));
  await workspace({ action: "control", id: a.id, command: "pause" });
  acceptFile(b.id, 0, image(2));
  assert.equal(b.status, "waiting");
  await workspace({ action: "control", id: a.id, command: "continue" });
  assert.throws(() => acceptFile(a.id, 0, image(3)), /变化/);
  await done(b.id);
  assert.equal(a.status, "failed");
  const old = await submit(plan("第二本", 3));
  acceptFile(old.id, 0, image(3));
  await done(old.id, "failed");
  assert.ok(fs.existsSync(path.join(root, "第二本/original/01/2.png")));
});
test("替换备份、恢复再备份，保留章节 ID、收藏和断点，确认删除备份", async () => {
  const name = "第二本";
  const inspect = async () =>
    (await workspace({ action: "inspect", name })).disk[0];
  const db = getStorage().sqlite;
  const read = () =>
    db
      .prepare(
        "SELECT c.id comic,ch.id chapter,i.id image,i.filename FROM comics c JOIN chapters ch ON c.id=ch.comic_id JOIN images i ON ch.id=i.chapter_id WHERE c.title=?",
      )
      .all(name);
  const before = read()[0];
  db.prepare("INSERT INTO favorites(comic_id) VALUES(?)").run(before.comic);
  db.prepare(
    "INSERT INTO reading_progress(comic_id,chapter_id,page_number,image_id) VALUES(?,?,0,?)",
  ).run(before.comic, before.chapter, before.image);
  const replace = await submit(plan(name, 4, (await inspect()).stamp));
  acceptFile(replace.id, 0, image(4));
  await done(replace.id);
  assert.equal(read().length, 1);
  assert.equal(read()[0].chapter, before.chapter);
  assert.equal(read()[0].filename, "4.png");
  assert.equal(
    db.prepare("SELECT image_id FROM reading_progress").get().image_id,
    read()[0].image,
  );
  const backup = (await workspace({ action: "state" })).backups[0];
  assert.ok(
    (
      await workspace({ action: "backup", id: backup.id, index: 0 })
    ).image.startsWith("data:image/png"),
  );
  const restore = await workspace({
    action: "restore",
    id: backup.id,
    replace: (await inspect()).stamp,
    confirmed: true,
  });
  await done(restore.job.id);
  assert.equal(read()[0].filename, "2.png");
  assert.equal((await workspace({ action: "state" })).backups.length, 2);
  assert.equal(
    db.prepare("SELECT comic_id FROM favorites").get().comic_id,
    before.comic,
  );
  await workspace({ action: "delete", ids: [backup.id], confirmed: true });
  assert.equal((await workspace({ action: "state" })).backups.length, 1);
});
test("维护锁冲突暂停队列，不改动既有文件", async () => {
  const lock = path.join(base, "maintenance.lock");
  fs.writeFileSync(lock, "fixture", { flag: "wx" });
  const job = await submit(plan("锁测试", 5));
  acceptFile(job.id, 0, image(5));
  await done(job.id, "paused");
  assert.equal((await workspace({ action: "state" })).halted, true);
  assert.equal(fs.readFileSync(lock, "utf8"), "fixture");
  fs.unlinkSync(lock);
  await workspace({ action: "control", id: job.id, command: "continue" });
  await done(job.id);
});
