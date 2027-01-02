const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const storage = require("../dist/db/storage");

async function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comic-cache-"));
  process.env.COMIC_DB_PATH = path.join(dir, "comic.db");
  process.env.COMIC_DB_READ_ONLY = "0";
  process.env.COMIC_ROOT = path.join(dir, "books");
  process.env.COMIC_MAINTENANCE_LOCK_DIR = dir;
  storage.initializeStorage();
  // ESM 以 URL 缓存模块，每个用例单独创建缓存实例，避免永久旁路状态跨用例传播。
  const cache = await import(`../dist/db/cache.js?case=${encodeURIComponent(dir)}`);
  t.after(async () => {
    await cache.closeCache();
    storage.closeStorage();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  return cache;
}

test("缓存按大小、条数和有效期限制，读取不会共享响应引用", async (t) => {
  const c = await setup(t);
  const { generation } = await c.cacheGet("0");
  assert.ok(generation);
  const { limit, maxEntryBytes } = c.cacheUsage();
  await c.cacheSet(
    "huge",
    "测".repeat(Math.ceil(maxEntryBytes / 3)),
    generation,
  );
  assert.equal(c.cacheUsage().entries, 0);
  for (let i = 0; i < limit; i++)
    await c.cacheSet(String(i), { i }, generation);
  const hit = await c.cacheGet("0");
  hit.value.i = 999;
  await c.cacheSet("overflow", "new", generation);
  assert.equal(c.cacheUsage().entries, limit);
  assert.deepEqual((await c.cacheGet("0")).value, { i: 0 });
  assert.equal((await c.cacheGet("1")).value, null);
  await c.cacheSet("short", 1, generation, 0.005);
  await sleep(20);
  assert.equal((await c.cacheGet("short")).value, null);
});

test("分组失效只影响相关响应，迟到结果不能填入新版本", async (t) => {
  const c = await setup(t);
  const detail = () => c.apiCacheGet("book", ["detail:1", "author-details"]);
  const recent = () => c.apiCacheGet("recent", ["recent"]);
  const before = await detail();
  await c.cacheSet("book", 1, before.generation, 60);
  await c.cacheSet("recent", 2, (await recent()).generation, 60);
  const inFlight = detail();
  await c.invalidateApiCache(["author-details"]);
  assert.equal((await inFlight).value, null);
  await c.cacheSet("book", 3, before.generation, 60);
  assert.equal((await detail()).value, null);
  assert.equal((await recent()).value, 2);
  for (let i = 0; i < 300; i++) await c.invalidateApiCache(["detail:" + i]);
  assert.equal((await detail()).value, null);
});

test("另一连接已提交的半批导入与隔离进程清理缓存使主服务淘汰旧命中", async (t) => {
  const c = await setup(t);
  const before = await c.cacheGet("old");
  await c.cacheSet("old", 1, before.generation);
  const other = storage.openStorage(storage.databasePath(), false);
  try {
    other.sqlite.exec("BEGIN");
    storage.bumpGeneration(other.sqlite);
    other.sqlite.exec("ROLLBACK");
    assert.equal((await c.cacheGet("old")).value, 1);
    const reading = c.cacheGet("old");
    const { transaction } = require("../dist/db/sqlite");
    transaction(other.sqlite, () => storage.bumpGeneration(other.sqlite));
    assert.equal((await reading).value, null);
  } finally {
    other.sqlite.close();
  }
  await c.cacheSet("old", 2, before.generation);
  const next = await c.cacheGet("old");
  assert.equal(next.value, null);
  await c.cacheSet("old", 3, next.generation);
  assert.equal((await c.cacheGet("old")).value, 3);
  execFileSync(
    process.execPath,
    [
      "-e",
      'require(process.argv[1]).clearCache().then(() => process.exit(0), () => process.exit(1))',
      require.resolve("../dist/services/maintenance/clear-cache"),
    ],
    {
      cwd: path.dirname(storage.databasePath()),
      windowsHide: true,
    },
  );
  assert.equal((await c.cacheGet("old")).value, null);
});

test("维护租约阻断跨周期读取，代际不可读时回源，整体失效失败则永久旁路", async (t) => {
  const c = await setup(t);
  const before = await c.cacheGet("book");
  await c.cacheSet("book", "old", before.generation);
  const reading = c.cacheGet("book");
  const finish = c.beginMaintenanceCache();
  assert.equal(c.cacheAvailability().chapter, "paused");
  assert.equal((await c.cacheGet("book")).generation, null);
  assert.equal(await finish(), "invalidated");
  assert.equal(await finish(), "invalidated");
  assert.equal((await reading).value, null);
  assert.equal((await c.cacheGet("book")).value, null);
  const { sqlite } = storage.getStorage();
  sqlite.exec("BEGIN; DELETE FROM library_state");
  assert.equal((await c.cacheGet("book")).generation, null);
  assert.equal(c.cacheAvailability().api, "unavailable");
  sqlite.exec("ROLLBACK");
  assert.ok((await c.cacheGet("book")).generation);
  sqlite.exec("PRAGMA query_only=ON");
  assert.equal(await c.beginMaintenanceCache()(), "disabled");
  sqlite.exec("PRAGMA query_only=OFF");
  await c.invalidateProjectCache();
  assert.equal(c.cacheAvailability().api, "disabled");
  assert.equal((await c.cacheGet("book")).generation, null);
});

test("后台报告 SQLite 和 Keyv，SQL 计数只归属当前请求", async (t) => {
  await setup(t);
  const { sqlite } = storage.getStorage();
  const { observeDatabase } = require("../dist/telemetry");
  const {
    createQueryObservation,
    runWithQueryObservation,
    finishQueryObservation,
  } = require("../dist/utils/query-observation");
  observeDatabase(sqlite);
  observeDatabase(sqlite);
  const insert = sqlite.prepare("INSERT INTO comics(id,title) VALUES(1,?)");
  const observation = createQueryObservation();
  await runWithQueryObservation(observation, async () => {
    insert.run("标题");
    await Promise.resolve();
    assert.throws(() => insert.run("重复"));
    sqlite.prepare("SELECT * FROM comics").all();
  });
  const record = finishQueryObservation(observation);
  assert.equal(record.available, true);
  assert.equal(record.attempts, 3);
  assert.equal(record.failed, 1);
  assert.equal(record.pending, 0);
  const { databaseReady } = require("../dist/services/readiness");
  assert.equal(await databaseReady(), true);
  const { infrastructureSnapshot } = require("../dist/services/dashboard");
  const info = await infrastructureSnapshot();
  assert.equal(info.storage.engine, "sqlite");
  assert.equal(info.cache.engine, "keyv");
  assert.equal(info.redis, "unavailable");
  assert.equal(info.library.comics, 1);
  assert.equal(record.attempts, 3);
});
