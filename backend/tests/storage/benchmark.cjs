const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const { monitorEventLoopDelay } = require("node:perf_hooks");
const { setTimeout: sleep } = require("node:timers/promises");
const { smallBooks, sample, isolate } = require("./sample.cjs");

function stats(values) {
  assert.ok(values.length);
  const sorted = [...values].sort((a, b) => a - b);
  const q = (p) => +sorted[Math.ceil(values.length * p) - 1].toFixed(3);
  return { n: values.length, median: q(0.5), p95: q(0.95), max: q(1) };
}

async function concurrent(db, sync, books) {
  const book = db
    .prepare(
      "SELECT c.id,ch.id AS chapter FROM comics c JOIN chapters ch ON ch.comic_id=c.id WHERE c.title='Sample'",
    )
    .get();
  const running = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(path.join(__dirname, "reader.cjs"), {
    workerData: { book, running },
  });
  const delay = monitorEventLoopDelay({ resolution: 1 });
  try {
    await once(worker, "message");
    const finished = once(worker, "message");
    // 导入中途失败时仍由 finally 收回线程。
    finished.catch(() => {});
    const pages = books.find((b) => b.title === "Sample").chapters[0].images;
    delay.enable();
    Atomics.store(running, 0, 1);
    Atomics.notify(running, 0);
    const start = performance.now();
    let passes = 0;
    do {
      // 反复触发真实的页码重排，每轮结束恢复原顺序。
      pages.reverse();
      await sync(books);
      passes++;
      // 避免同步任务连续抢回写锁，使独立的进度连接饥饿。
      await sleep(2);
    } while (passes % 2 || performance.now() - start < 600);
    Atomics.store(running, 0, 2);
    const [samples] = await finished;
    const progress = db
      .prepare("SELECT revision FROM reading_progress WHERE comic_id=?")
      .get(book.id);
    assert.equal(progress.revision, samples.progress.length);
    return {
      passes,
      firstRead: {
        list: +samples.list[0].toFixed(3),
        chapter: +samples.chapter[0].toFixed(3),
      },
      list: stats(samples.list.slice(1)),
      chapter: stats(samples.chapter.slice(1)),
      rssMiB: +(samples.rss / 1048576).toFixed(1),
      progress: stats(samples.progress),
      readerLag: stats(samples.lag),
      syncLagMax: +(delay.max / 1e6).toFixed(3),
    };
  } finally {
    delay.disable();
    await worker.terminate();
  }
}

async function benchmark(root, db) {
  const { scanComics } = require("../../dist/services/maintenance/scan");
  const { seed } = require("../../dist/services/maintenance/seed");
  const sync = (books) => seed(books, root);
  smallBooks(root);
  await sync(scanComics(root));
  const addition = sample(root);
  const count = db.prepare(
    "SELECT COUNT(*) AS n FROM images i JOIN chapters ch ON ch.id=i.chapter_id JOIN comics c ON c.id=ch.comic_id WHERE c.title='Sample'",
  );
  const times = { first: [], unchanged: [], append: [], scan: [] };
  let books;
  for (let i = 0; i < 5; i++) {
    if (i) {
      fs.unlinkSync(addition);
      db.exec("DELETE FROM comics WHERE title='Sample'");
    }
    for (const phase of ["first", "unchanged", "append"]) {
      if (phase === "append") fs.writeFileSync(addition, "");
      const start = performance.now();
      books = scanComics(root);
      const scanned = performance.now();
      await sync(books);
      times[phase].push(performance.now() - scanned);
      times.scan.push(scanned - start);
      const row = count.get();
      assert.equal(row.n, phase === "append" ? 501 : 500);
    }
  }
  const load = await concurrent(db, sync, books);
  const size = db
    .prepare(
      "SELECT (SELECT page_count FROM pragma_page_count)*(SELECT page_size FROM pragma_page_size) AS bytes, SUM(CASE WHEN type='index' THEN pgsize ELSE 0 END) AS indexBytes FROM dbstat JOIN sqlite_schema USING(name)",
    )
    .get();
  return {
    sqlite: db.prepare("SELECT sqlite_version() AS version").get().version,
    ...size,
    ...Object.fromEntries(Object.entries(times).map(([k, v]) => [k, stats(v)])),
    ...load,
  };
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "comic-bench-"));
  const cwd = process.cwd();
  let db;
  try {
    // 先隔离工作目录和配置，再导入会读取 .env 的模块。
    process.chdir(tmp);
    for (const key of Object.keys(process.env)) {
      if (/^(COMIC_|IMAGE_MAX_|PORT$)/i.test(key))
        delete process.env[key];
    }
    const root = isolate(tmp);
    const storage = require("../../dist/db/storage");
    storage.initializeStorage();
    db = storage.openStorage(process.env.COMIC_DB_PATH, false).sqlite;
    console.log(process.version, process.platform, process.arch, "ms");
    // 只在独立基准进程内屏蔽样本导入进度，保留标准错误和最终报告。
    const write = process.stdout.write;
    let report;
    try {
      process.stdout.write = () => true;
      report = await benchmark(root, db);
    } finally {
      process.stdout.write = write;
    }
    console.log(JSON.stringify(report));
  } finally {
    db?.close();
    process.chdir(cwd);
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
