const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "comic-import-"));
const root = path.join(temp, "books");
const cwd = process.cwd();
process.chdir(temp);
process.env.COMIC_ROOT = root;
process.env.COMIC_MAINTENANCE_LOCK_DIR = temp;
process.env.COMIC_DB_READ_ONLY = "0";
delete process.env.COMIC_LIBRARY_ID;
delete process.env.COMIC_LEGACY_ROOT;
const {
  initializeStorage,
  closeStorage,
  backupStorage,
} = require("../dist/db/storage");
const { seed, syncComics } = require("../dist/services/maintenance/seed");
const { scanComics } = require("../dist/services/maintenance/scan");
const { previewMissing } = require("../dist/services/maintenance/preview-missing");
const {
  acquireLocalMaintenanceLock,
} = require("../dist/utils/local-maintenance-lock");
const { fixChapterOrder } = require("../dist/services/maintenance/fix-chapter-order");
const { renameComic } = require("../dist/services/maintenance/rename-comic");
after(() => {
  closeStorage();
  process.chdir(cwd);
  return fs.promises.rm(temp, { recursive: true, force: true });
});

let next = 0;
async function withRestoredCopy(check) {
  const original = process.env.COMIC_DB_PATH;
  const copy = original + ".restored";
  await backupStorage(original, copy);
  process.env.COMIC_DB_PATH = copy;
  try {
    await check();
  } finally {
    closeStorage();
    process.env.COMIC_DB_PATH = original;
  }
}

function fixture(t) {
  const file = path.join(temp, ++next + ".db");
  process.env.COMIC_DB_PATH = file;
  initializeStorage();
  const db = new DatabaseSync(file);
  t.after(() => {
    db.close();
    closeStorage();
    delete process.env.COMIC_LIBRARY_ID;
    delete process.env.COMIC_LEGACY_ROOT;
    process.env.COMIC_DB_READ_ONLY = "0";
  });
  // 原生 SQLite 行没有原型，转换后与用例中的普通对象逐字段比较。
  const one = (sql, ...params) => {
    const row = db.prepare(sql).get(...params);
    return row && { ...row };
  };
  const all = (sql, ...params) => db.prepare(sql).all(...params).map(row => ({ ...row }));
  const generation = () =>
    one("SELECT generation FROM library_state").generation;
  return { db, one, all, generation };
}

function diskBook(name) {
  const folder = path.join(root, name, "original", "第1话");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, "001.jpg");
  fs.writeFileSync(file, "sample");
  return file;
}

// 即使入口完全漏读配置，默认库、扫描结果和同步历史也只会指向隔离目录。
function isolatedCli() {
  const dir = fs.mkdtempSync(path.join(temp, "cli-"));
  for (const name of ["dist", "drizzle", "package.json"])
    fs.cpSync(path.join(__dirname, "..", name), path.join(dir, name), {
      recursive: true,
    });
  // ESM 通过包目录解析依赖，测试数据和构建产物仍保留在临时目录内。
  fs.symlinkSync(
    path.resolve(__dirname, "../node_modules"),
    path.join(dir, "node_modules"),
    "junction",
  );
  return dir;
}

test("工作进程直接同步并仅记录一次历史，无效命令在校验阶段停止", async (t) => {
  library(t);
  const { one } = fixture(t);
  diskBook("样本");
  const { confirmation } = await previewMissing();
  const dir = isolatedCli();
  const history = path.join(dir, "data", "sync-history");
  const records = () => fs.readdirSync(history).map((name) =>
    JSON.parse(fs.readFileSync(path.join(history, name), "utf8")),
  );
  const bad = spawnSync(process.execPath, ["dist/scripts/sync.js", "--confirm-missing", "bad"], {
    cwd: dir, encoding: "utf8", timeout: 10000,
  });
  assert.equal(bad.status, 1, bad.stderr);
  assert.deepEqual(records().map((r) => r.stage), ["validate"]);
  assert.equal(one("SELECT count(*) AS n FROM comics").n, 0);

  const child = require("node:child_process").fork("dist/scripts/maintenance-worker.js", [], {
    cwd: dir, timeout: 15000, silent: true, execArgv: [],
  });
  child.stderr.resume();
  const messages = [];
  let stdout = "";
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.on("message", (message) => messages.push(message));
  const exit = require("node:events").once(child, "close");
  child.send({ operation: "sync", confirmation });
  assert.equal((await exit)[0], 0);
  assert.equal(stdout, "");
  const result = messages.at(-1);
  assert.equal(result.type, "result");
  assert.equal(result.ok, true);
  assert.equal(result.data.database, "completed");
  assert.equal(result.data.scannedComics, 1);
  assert.equal(messages.some((m) => m.stage === "import" && m.progress?.current === 1 && m.progress.total === 1), true);
  assert.equal(JSON.stringify(messages).includes(root), false);
  assert.equal(records().length, 2);
  assert.deepEqual(records().find((r) => r.runId === result.data.runId), result.data);
  assert.equal(one("SELECT count(*) AS n FROM comics").n, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "data", "scan.json"))).length, 1);
});

test("隔离排序服务加载 .env 的库路径、只读开关与锁目录", (t) => {
  const dir = isolatedCli();
  const fallback = path.join(dir, "data/comic.db");
  const target = path.join(dir, "chosen.db");
  for (const file of [fallback, target]) {
    initializeStorage(file);
    const db = new DatabaseSync(file);
    try {
      db.exec("INSERT INTO comics(title) VALUES('样本'); INSERT INTO chapters(comic_id,title,sort_order) VALUES(1,'章',55)");
    } finally {
      db.close();
    }
  }
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^COMIC_/i.test(key)) delete env[key];
  }
  const run = (readOnly) => {
    fs.writeFileSync(
      path.join(dir, ".env"),
      "COMIC_DB_PATH=chosen.db\nCOMIC_DB_READ_ONLY=" + readOnly +
        "\nCOMIC_MAINTENANCE_LOCK_DIR=locks\n",
    );
    const result = spawnSync(process.execPath, [
      "--input-type=module",
      "-e",
      'import { fixChapterOrder } from "./dist/services/maintenance/fix-chapter-order.js"; await fixChapterOrder()',
    ], {
      cwd: dir,
      env,
      encoding: "utf8",
      timeout: 10000,
    });
    if (result.error) throw result.error;
    return result.status;
  };
  const order = (file) => {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      return db.prepare("SELECT sort_order FROM chapters").get().sort_order;
    } finally {
      db.close();
    }
  };
  assert.equal(run(1), 1);
  assert.equal(order(target), 55);
  const lock = path.join(dir, "locks/maintenance.lock");
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, "held", { flag: "wx" });
  assert.equal(run(0), 1);
  assert.equal(order(target), 55);
  fs.unlinkSync(lock);
  assert.equal(run(0), 0);
  assert.equal(order(target), 0);
  assert.equal(order(fallback), 55);
});
function library(t) {
  fs.mkdirSync(root);
  t.after(() => fs.promises.rm(root, { recursive: true, force: true }));
}

function book(count, chapterCount = 1) {
  return {
    title: "漫画",
    author: null,
    path: "/book",
    name: "漫画",
    chapters: Array.from({ length: chapterCount }, (_, c) => ({
      name: "第" + c + "章",
      path: "/book/" + c,
      images: Array.from({ length: count }, (_, i) => ({
        filename: i + ".jpg",
        path: "/book/" + c + "/" + i + ".jpg",
      })),
    })),
  };
}

function rootedBook(name, count = 1, chapterCount = 1) {
  const input = book(count, chapterCount);
  input.name = input.title = name;
  input.path = path.join(root, name);
  for (const chapter of input.chapters) {
    chapter.path = path.join(input.path, chapter.name);
    for (const image of chapter.images)
      image.path = path.join(chapter.path, image.filename);
  }
  return input;
}

test("中途补页保留原图 ID，调整页码但不重写历史断点", async (t) => {
  const { one, db } = fixture(t);
  const comic = book(4);
  const pages = comic.chapters[0].images;
  const [missing] = pages.splice(1, 1);
  await seed([comic]);
  const { id } = one("SELECT id FROM images WHERE page_number=1");
  db.prepare(
    "INSERT INTO reading_progress(comic_id,chapter_id,page_number,image_id,revision) VALUES(1,1,1,?,12)",
  ).run(id);
  pages.splice(1, 0, missing);
  await seed([comic]);
  assert.equal(
    one("SELECT page_number FROM images WHERE id=?", id).page_number,
    2,
  );
  assert.deepEqual(
    one("SELECT page_number,image_id,revision FROM reading_progress"),
    { page_number: 1, image_id: id, revision: 12 },
  );
});

test("图片 ID 耗尽时回滚整批，最后一个合法 ID 仍可用于阅读进度", async (t) => {
  const { db, one, all, generation } = fixture(t);
  await seed([book(1)]);
  db.exec("UPDATE sqlite_sequence SET seq=4294967294 WHERE name='images'");
  const before = generation();
  await assert.rejects(seed([book(3)]), /图片 ID 已耗尽/);
  assert.equal(generation(), before);
  assert.deepEqual(all("SELECT id FROM images"), [{ id: 1 }]);
  assert.equal(
    one("SELECT seq FROM sqlite_sequence WHERE name='images'").seq,
    4294967294,
  );

  const comic = book(2);
  await seed([comic]);
  assert.equal(one("SELECT id FROM images WHERE page_number=1").id, 4294967295);
  db.exec(
    "INSERT INTO reading_progress(comic_id,chapter_id,page_number,image_id,revision) VALUES(1,1,1,4294967295,1)",
  );
  await assert.rejects(seed([book(3)]), /图片 ID 已耗尽/);
  assert.equal(
    one("SELECT seq FROM sqlite_sequence WHERE name='images'").seq,
    4294967295,
  );
  assert.equal(one("SELECT count(*) AS n FROM images").n, 2);
  comic.chapters[0].images.reverse();
  await seed([comic]);
  assert.equal(
    one("SELECT page_number FROM images WHERE id=4294967295").page_number,
    0,
  );
  assert.equal(
    one("SELECT image_id FROM reading_progress").image_id,
    4294967295,
  );
});

test("图片 ID 耗尽时同步命令报告导入失败，保留已提交批次", async (t) => {
  library(t);
  const { db, one } = fixture(t);
  const dir = path.dirname(diskBook("边界"));
  await seed(scanComics(root), root);
  db.exec("UPDATE sqlite_sequence SET seq=4294967095 WHERE name='images'");
  for (let i = 2; i <= 202; i++) {
    fs.writeFileSync(
      path.join(dir, String(i).padStart(3, "0") + ".jpg"),
      "sample",
    );
  }
  const result = spawnSync(process.execPath, ["dist/scripts/sync.js"], {
    cwd: isolatedCli(),
    encoding: "utf8",
    timeout: 15000,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 1);
  const summary = JSON.parse(result.stderr.trim().split(/\r?\n/).at(-1));
  assert.equal(summary.stage, "import");
  assert.equal(summary.database, "partial-or-unknown");
  assert.match(summary.message, /图片 ID 已耗尽/);
  assert.deepEqual(one("SELECT count(*) AS n,max(id) AS last FROM images"), {
    n: 201,
    last: 4294967295,
  });
});

test("图片 ID 耗尽时不软删除已确认的缺失漫画", async (t) => {
  library(t);
  const { db, one } = fixture(t);
  const missing = diskBook("缺失");
  const dir = path.dirname(diskBook("补页"));
  for (let i = 1; i <= 3; i++) diskBook("保留" + i);
  const scan = () => scanComics(root);
  await seed(scan(), root);

  // 将一本书的唯一图片移到另一本，缺失比例恰好为允许的 20%。
  const added = path.join(dir, "002.jpg");
  fs.renameSync(missing, added);
  db.exec("UPDATE sqlite_sequence SET seq=4294967295 WHERE name='images'");
  const preview = await previewMissing();
  assert.equal(preview.missingGuard.blocked, false);
  assert.deepEqual(
    preview.candidates.map((book) => book.title),
    ["缺失"],
  );
  const deletedAt = () =>
    one("SELECT deleted_at FROM comics WHERE id=?", preview.candidates[0].id)
      .deleted_at;
  const run = () =>
    syncComics(scan, root, async () => {}, undefined, preview.confirmation);
  await assert.rejects(run(), /图片 ID 已耗尽/);
  assert.equal(deletedAt(), null);

  // 去掉需要新 ID 的补页，同一候选在正常同步后应被软删除。
  fs.unlinkSync(added);
  await run();
  assert.ok(deletedAt());
});

test("401 页按批提交，无变化时零写入；保留旧索引、ID、入库时间和原尺寸", async (t) => {
  const { db, one, all, generation } = fixture(t);
  const comic = book(401);
  await seed([comic]);
  assert.equal(generation(), 5);
  assert.equal(one("SELECT image_dir FROM chapters").image_dir, "/book/0/");
  assert.equal(one("SELECT count(*) AS n FROM images WHERE path=''").n, 401);
  assert.equal(
    one(
      "SELECT count(*) AS n FROM images WHERE width IS NULL AND height IS NULL",
    ).n,
    401,
  );
  db.exec(`UPDATE images SET width=800,height=1200 WHERE id=1;
    INSERT INTO images(chapter_id,filename,path,page_number) VALUES(1,'旧.jpg','/old.jpg',999);`);
  const before = all("SELECT * FROM images ORDER BY id");
  await seed([comic]);
  assert.equal(generation(), 5);
  assert.equal(comic.chapters[0].images[0].width, 800);
  assert.equal(comic.chapters[0].images[0].height, 1200);
  assert.deepEqual(all("SELECT * FROM images ORDER BY id"), before);
  comic.chapters[0].images.reverse();
  comic.chapters[0].images[0].path = "/new'path.jpg";
  await seed([comic]);
  assert.deepEqual(
    one("SELECT page_number,width,height,path FROM images WHERE id=1"),
    { page_number: 400, width: 800, height: 1200, path: "" },
  );
  assert.equal(
    one("SELECT path FROM image_paths WHERE id=1").path,
    "/book/0/0.jpg",
  );
  assert.equal(
    one("SELECT path FROM image_paths WHERE id=401").path,
    "/new'path.jpg",
  );
  assert.equal(
    one("SELECT cover_path FROM comics").cover_path,
    "/new'path.jpg",
  );
  comic.chapters[0].images[400].path = "/changed";
  await seed([comic]);
  assert.equal(
    one("SELECT seq FROM sqlite_sequence WHERE name='images'").seq,
    402,
  );
  assert.deepEqual(one("SELECT width,height FROM images WHERE id=1"), {
    width: null,
    height: null,
  });
});

test("重复漫画和章节能读到前批次，排序写入和标题大小写沿用扫描行为", async (t) => {
  const { one, all } = fixture(t);
  const comic = rootedBook("漫画", 2, 2);
  comic.title = "BOOK";
  const later = structuredClone(comic);
  later.title = "book";
  later.chapters.reverse();
  const duplicate = structuredClone(later.chapters[0]);
  duplicate.images[0].path = "/changed.jpg";
  later.chapters.push(duplicate);
  await seed([comic, later], root);
  assert.deepEqual(all("SELECT id,deleted_at FROM comics"), [
    { id: 1, deleted_at: null },
  ]);
  assert.deepEqual(all("SELECT sort_order FROM chapters ORDER BY id"), [
    { sort_order: 1 },
    { sort_order: 2 },
  ]);
  assert.equal(one("SELECT count(*) AS n FROM images").n, 4);
  assert.equal(
    one("SELECT path FROM image_paths WHERE chapter_id=2 AND page_number=0")
      .path,
    "/changed.jpg",
  );
});

test("故障仅回滚当前批次，已提交内容和代际可见，中断后可重试", async (t) => {
  const { db, one, generation } = fixture(t);
  const comic = rootedBook("漫画", 401);
  db.exec(
    "CREATE TRIGGER fail_insert BEFORE INSERT ON images WHEN new.page_number=220 BEGIN SELECT RAISE(ABORT,'导入故障'); END",
  );
  await assert.rejects(seed([comic], root), /导入故障/);
  assert.equal(one("SELECT count(*) AS n FROM images").n, 200);
  assert.equal(generation(), 3);
  db.exec("DROP TRIGGER fail_insert");
  await seed([comic], root);
  assert.equal(one("SELECT count(*) AS n FROM images").n, 401);
  assert.equal(one("SELECT count(*) AS n FROM images WHERE path=''").n, 401);
  assert.equal(one("SELECT id FROM images WHERE page_number=0").id, 1);
  assert.equal(generation(), 6);
});

test("开头补页中断造成重号时，按章节实际数组下标读写断点，重试不覆盖进度", async (t) => {
  const { db, one } = fixture(t);
  const { getChapterImages } = require("../dist/services/chapters");
  const { updateComicProgress } = require("../dist/services/comics");
  const comic = book(201);
  await seed([comic]);
  const target = one("SELECT id FROM images WHERE page_number=199").id;
  comic.chapters[0].images.unshift({ filename: "new.jpg", path: "/book/0/new.jpg" });
  db.exec(`CREATE TRIGGER stop_second BEFORE UPDATE OF page_number ON images
    WHEN new.page_number=200 BEGIN SELECT RAISE(ABORT,'暂停第二批'); END`);
  await assert.rejects(seed([comic]), /暂停第二批/);
  assert.equal(one("SELECT count(*) n FROM images WHERE page_number=199").n, 2);
  const partial = await getChapterImages(1);
  assert.equal(partial[200].id, target);
  assert.equal(partial[200].page_number, 200);
  const result = await updateComicProgress(1, 1, 199, 0, target);
  assert.equal(result.pageNumber, 200);
  assert.equal(result.requestedPageNumber, 199);
  db.exec("DROP TRIGGER stop_second");
  await seed([comic]);
  assert.equal((await getChapterImages(1))[200].id, target);
  assert.deepEqual(one("SELECT image_id,page_number,revision FROM reading_progress"),
    { image_id: target, page_number: 200, revision: 1 });
});

test("换目录恰好两批，失败重试时新旧路径均可读，完成后重复扫描不再写", async (t) => {
  const { db, one, generation } = fixture(t);
  const comic = book(400);
  await seed([comic]);
  db.exec(`UPDATE images SET width=123,height=456;
    CREATE TRIGGER fail_move BEFORE UPDATE ON images WHEN new.page_number=250
    BEGIN SELECT RAISE(ABORT,'换目录故障'); END`);
  const pages = comic.chapters[0].images;
  for (const image of pages) image.path = "/new/" + image.filename;
  await assert.rejects(seed([comic]), /换目录故障/);
  const read = (id) => one("SELECT path,width FROM image_paths WHERE id=?", id);
  assert.deepEqual(read(200), { path: "/new/199.jpg", width: null });
  assert.deepEqual(read(201), { path: "/book/0/200.jpg", width: 123 });
  db.exec("DROP TRIGGER fail_move");
  await seed([comic]);
  assert.deepEqual(read(201), { path: "/new/200.jpg", width: null });
  assert.equal(one("SELECT image_dir FROM chapters").image_dir, "/new/");
  assert.equal(one("SELECT count(*) AS n FROM images WHERE path=''").n, 400);
  const v = generation();
  await seed([comic]);
  assert.equal(generation(), v);
});

test("空扫描及缺失比例超限在首次写入前拒绝，恰好 20% 允许且状态变更整体回滚", async (t) => {
  const { db, one, all, generation } = fixture(t);
  const books = Array.from({ length: 10 }, (_, i) => rootedBook("卷" + i));
  await seed(books, root);
  db.exec(`INSERT INTO favorites(comic_id) VALUES(1);
    INSERT INTO reading_progress(comic_id,chapter_id,page_number,revision) VALUES(1,1,0,5);
    CREATE TRIGGER fail_missing BEFORE UPDATE OF deleted_at ON comics WHEN new.id=2 BEGIN SELECT RAISE(ABORT,'标记故障'); END`);
  const original = generation();
  await assert.rejects(seed([], root), /扫描未发现漫画/);
  await assert.rejects(seed([...books.slice(3), book(1)], root), /缺失数量/);
  assert.equal(one("SELECT count(*) AS n FROM comics").n, 10);
  await assert.rejects(seed(books.slice(2), root), /标记故障/);
  assert.deepEqual(
    all("SELECT id FROM comics WHERE deleted_at IS NOT NULL"),
    [],
  );
  assert.equal(generation(), original);
  db.exec("DROP TRIGGER fail_missing");
  await seed(books.slice(2), root);
  assert.deepEqual(
    all("SELECT id FROM comics WHERE deleted_at IS NOT NULL ORDER BY id"),
    [{ id: 1 }, { id: 2 }],
  );
  await seed(books, root);
  assert.deepEqual(
    all("SELECT id FROM comics WHERE deleted_at IS NOT NULL"),
    [],
  );
  assert.equal(
    one(
      "SELECT revision FROM reading_progress JOIN favorites USING(comic_id) WHERE comic_id=1",
    ).revision,
    5,
  );
});

test("隔离其他书库、未知所属和旧记录，Windows 根目录忽略大小写", async (t) => {
  const { db, all } = fixture(t);
  const books = Array.from({ length: 4 }, (_, i) => rootedBook("保留" + i));
  await seed(books, root);
  const original = process.platform === "win32" ? root.toUpperCase() : root;
  db.prepare("INSERT INTO comics(title,cover_path) VALUES('旧记录',?)").run(
    path.join(original, "old", "01.jpg"),
  );
  db.exec(
    "INSERT INTO comics(title,source_root) VALUES('异库','library:other'),('未知',NULL)",
  );
  await seed(books, root);
  assert.deepEqual(
    all("SELECT title FROM comics WHERE deleted_at IS NOT NULL"),
    [{ title: "旧记录" }],
  );
});

test("精确标题优先于大小写回退，歧义在写入前拒绝", async (t) => {
  const { db, all, generation } = fixture(t);
  const names = ["Foo", "FOO", "C", "D", "E"];
  const insert = db.prepare(
    "INSERT INTO comics(title,source_root) VALUES(?,?)",
  );
  for (const title of names) insert.run(title, root);
  const scan = names.map((name) => rootedBook(name));
  await seed(scan, root);
  assert.deepEqual(
    all(
      "SELECT c.id,c.deleted_at,i.path FROM comics c JOIN chapters h ON h.comic_id=c.id JOIN image_paths i ON i.chapter_id=h.id ORDER BY c.id",
    ),
    scan.map((item, index) => ({
      id: index + 1,
      deleted_at: null,
      path: item.chapters[0].images[0].path,
    })),
  );
  const v = generation();
  await assert.rejects(
    seed([rootedBook("新书"), rootedBook("foo")], root),
    /歧义/,
  );
  assert.equal(generation(), v);
  insert.run("Foo", root);
  await assert.rejects(seed(scan, root), /歧义/);
  assert.equal(generation(), v);
});

test("标题大小写变化且候选唯一时复用原漫画和图片 ID", async (t) => {
  const { one } = fixture(t);
  await seed([rootedBook("Foo")], root);
  const changed = rootedBook("foo");
  await seed([changed], root);
  assert.deepEqual(
    one(
      "SELECT c.id,i.id AS image_id,i.path FROM comics c JOIN chapters h ON c.id=h.comic_id JOIN image_paths i ON i.chapter_id=h.id WHERE c.deleted_at IS NULL",
    ),
    { id: 1, image_id: 1, path: changed.chapters[0].images[0].path },
  );
});

test("不同目录匹配同一本书或同一章时，缺失预览和同步都拒绝", async (t) => {
  library(t);
  const { generation } = fixture(t);
  diskBook("[A]Foo");
  diskBook("[A] Foo");
  await assert.rejects(previewMissing(), /同一漫画/);
  await assert.rejects(seed(scanComics(root), root), /同一漫画/);
  fs.renameSync(path.join(root, "[A] Foo"), path.join(temp, "ambiguous"));
  const dir = path.join(root, "[A]Foo");
  const single = scanComics(root);
  single[0].chapters.push({ ...single[0].chapters[0], path: dir });
  await assert.rejects(seed(single, root), /同一章节/);
  fs.writeFileSync(path.join(dir, "001.jpg"), "root");
  await assert.rejects(previewMissing(), /original/);
  await assert.rejects(
    syncComics(() => scanComics(root), root, async () => {}),
    /original/,
  );
  assert.equal(generation(), 0);
});

test("默认模式不能接管异库同名书，显式旧根允许换盘", async (t) => {
  library(t);
  const { db, one, generation } = fixture(t);
  const current = diskBook("书");
  const other = path.join(temp, "other-root");
  const old = path.join(other, "书", "original", "第1话", "001.jpg");
  db.prepare(
    "INSERT INTO comics(title,source_root,cover_path) VALUES('书',?,?)",
  ).run(other, old);
  db.exec("INSERT INTO favorites(comic_id) VALUES(1)");
  await assert.rejects(seed(scanComics(root)), /必须指定根目录/);
  for (const owner of [other, null]) {
    db.prepare("UPDATE comics SET source_root=?").run(owner);
    await assert.rejects(previewMissing(), /其他书库/);
    await assert.rejects(seed(scanComics(root), root), /其他书库/);
    assert.deepEqual(one("SELECT source_root,cover_path FROM comics"), {
      source_root: owner,
      cover_path: old,
    });
    assert.equal(generation(), 0);
  }
  process.env.COMIC_LEGACY_ROOT = other;
  await seed(scanComics(root), root);
  assert.deepEqual(
    one(
      "SELECT source_root,cover_path FROM comics JOIN favorites ON id=comic_id",
    ),
    { source_root: root, cover_path: current },
  );
});

test("换库或缺失候选变化使校验码失效，预览无写入且最终确认在状态事务之前", async (t) => {
  library(t);
  const { db, one, generation } = fixture(t);
  for (let i = 0; i < 5; i++) diskBook("书" + i);
  const scan = () => scanComics(root);
  await seed(scan(), root);
  fs.renameSync(path.join(root, "书0"), path.join(temp, "removed-book"));
  const v = generation();
  const preview = await previewMissing();
  assert.equal(preview.candidates.length, 1);
  assert.equal(generation(), v);
  assert.equal(preview.missingGuard.blocked, false);
  const run = (confirmation, onStage) =>
    syncComics(scan, root, async () => {}, onStage, confirmation);
  await withRestoredCopy(async () => {
    const copy = await previewMissing();
    assert.deepEqual(copy.candidates, preview.candidates);
    assert.notEqual(copy.confirmation, preview.confirmation);
    assert.ok(
      !JSON.stringify(copy).includes(path.basename(process.env.COMIC_DB_PATH)),
    );
    await assert.rejects(run(preview.confirmation), /重新预览/);
  });
  db.exec("UPDATE library_state SET identity='after-restore'");
  await assert.rejects(run(preview.confirmation), /重新预览/);
  const next = await previewMissing();
  assert.notEqual(next.confirmation, preview.confirmation);
  diskBook("新书");
  await assert.rejects(
    run(next.confirmation, (stage) => {
      if (stage === "mark-missing")
        db.exec("UPDATE comics SET title='已更改' WHERE title='书0'");
    }),
    /重新预览/,
  );
  assert.equal(
    one("SELECT count(*) AS n FROM comics WHERE deleted_at IS NOT NULL").n,
    0,
  );
  assert.ok(one("SELECT id FROM comics WHERE title='新书'"));
  await run((await previewMissing()).confirmation);
  assert.ok(
    one("SELECT deleted_at FROM comics WHERE title='已更改'").deleted_at,
  );
});

test("持锁时其他进程无法扫描或写入，收尾失败会释放锁，观察故障不干扰重试", async (t) => {
  const { generation } = fixture(t);
  const release = acquireLocalMaintenanceLock();
  let scans = 0;
  const scan = () => {
    scans++;
    return [rootedBook("漫画")];
  };
  try {
    const other = spawnSync(
      process.execPath,
      [path.resolve(__dirname, "../dist/scripts/preview-missing.js")],
      { cwd: temp, env: process.env, encoding: "utf8", timeout: 10000 },
    );
    assert.equal(other.status, 1);
    assert.match(other.stderr, /缺失预览失败/);
    await assert.rejects(
      syncComics(scan, root, async () => {}),
      /维护/,
    );
    assert.equal(scans, 0);
    assert.equal(generation(), 0);
  } finally {
    release();
  }
  await assert.rejects(
    syncComics(scan, root, async () => {
      throw Error("收尾失败");
    }),
    /收尾失败/,
  );
  assert.ok(generation() > 0);
  await syncComics(
    scan,
    root,
    async () => {},
    () => {
      throw Error("忽略观察故障");
    },
  );
  assert.equal(scans, 2);
});

test("只读模式允许健康检查和预览，禁止扫描写入和修复", async (t) => {
  library(t);
  const { generation } = fixture(t);
  diskBook("书");
  process.env.COMIC_DB_READ_ONLY = "1";
  const health =
    await require("../dist/services/maintenance/library-health").libraryHealth();
  assert.equal(health.images, 1);
  assert.equal((await previewMissing()).scannedComics, 1);
  await assert.rejects(
    syncComics(
      () => assert.fail("不应扫描"),
      root,
      async () => {},
    ),
    /只读/,
  );
  await assert.rejects(fixChapterOrder(), /只读/);
  await assert.rejects(renameComic(1, "新目录", "a".repeat(64)), /只读/);
  const { organizeComic } = require("../dist/services/maintenance/organize");
  const dir = path.join(root, "待整理");
  fs.mkdirSync(dir);
  const image = path.join(dir, "001.jpg");
  fs.writeFileSync(image, "original");
  assert.equal(organizeComic(dir, true), 0);
  assert.throws(() => organizeComic(dir, false), /只读/);
  assert.equal(fs.readFileSync(image, "utf8"), "original");
  assert.equal(generation(), 0);
});

test("相同书库换盘仍保留主键和扫描快照，超长路径与错库在写入前失败", async (t) => {
  const { db, one, generation } = fixture(t);
  process.env.COMIC_LIBRARY_ID = "main";
  process.env.COMIC_LEGACY_ROOT = "D:/old";
  db.exec(`INSERT INTO comics(id,title,cover_path,source_root) VALUES(101,'漫画','D:/old/漫画/第0章/0.jpg','D:/old');
    INSERT INTO chapters(id,comic_id,title) VALUES(202,101,'第0章');
    INSERT INTO images(id,chapter_id,filename,path,width,height) VALUES(303,202,'0.jpg','D:/old/漫画/第0章/0.jpg',80,120)`);
  const input = book(1);
  const image = input.chapters[0].images[0];
  image.path = path.join(root, "x".repeat(501));
  await assert.rejects(seed([input], root), /长度/);
  assert.equal(generation(), 0);
  image.path = path.join(root, "漫画", "第0章", "0.jpg");
  await seed([input], root);
  const stored = "library:main/漫画/第0章/0.jpg";
  assert.deepEqual(
    one("SELECT path,width,chapter_id FROM image_paths WHERE id=303"),
    { path: stored, width: null, chapter_id: 202 },
  );
  assert.equal(
    one("SELECT cover_path FROM comics WHERE id=101").cover_path,
    stored,
  );
  assert.equal(path.isAbsolute(image.path), true);
  delete process.env.COMIC_LEGACY_ROOT;
  const v = generation();
  const moved = path.join(temp, "otherDrive");
  image.path = path.join(moved, "漫画", "第0章", "0.jpg");
  await seed([input], moved);
  process.env.COMIC_LIBRARY_ID = "other";
  await assert.rejects(seed([input], moved), /书库/);
  assert.equal(generation(), v);
});

test("章节修复按书更新顺序及封面，不重复写，空章节不改封面", async (t) => {
  const { db, one } = fixture(t);
  const comic = book(1, 2);
  comic.chapters.reverse();
  await seed([comic]);
  db.exec("INSERT INTO comics(title,cover_path) VALUES('空书','keep')");
  const result = await fixChapterOrder(() => {
    throw Error("观察故障");
  });
  assert.equal(result.chaptersFixed, 2);
  assert.equal(result.comicsFixed, 1);
  assert.equal(
    one("SELECT cover_path FROM comics WHERE id=1").cover_path,
    "/book/0/0.jpg",
  );
  assert.equal(
    one("SELECT cover_path FROM comics WHERE id=2").cover_path,
    "keep",
  );
  assert.equal((await fixChapterOrder()).chaptersFixed, 0);
});

test("改名保留收藏、进度和原 ID，换库拒绝旧确认，图片更新失败则整书回滚", async (t) => {
  library(t);
  const { db, one, generation } = fixture(t);
  const old = diskBook("旧书");
  await seed(scanComics(root), root);
  assert.equal(one("SELECT path FROM images WHERE id=1").path, "");
  assert.equal(
    (await require("../dist/services/maintenance/library-health").libraryHealth()).total,
    0,
  );
  db.exec(`INSERT INTO favorites(comic_id) VALUES(1);
    INSERT INTO reading_progress(comic_id,chapter_id,page_number,revision,image_id) VALUES(1,1,0,8,1);
    UPDATE images SET width=200,height=300;`);
  fs.renameSync(path.join(root, "旧书"), path.join(root, "新书"));
  const preview = await renameComic(1, "新书");
  assert.equal(preview.kind, "preview");
  let confirmation = preview.data.confirmation;
  assert.match(confirmation, /^[0-9a-f]{64}$/);
  await withRestoredCopy(async () => {
    await assert.rejects(renameComic(1, "新书", confirmation), /预览已变化/);
  });
  db.exec("UPDATE library_state SET identity='new-library'");
  await assert.rejects(renameComic(1, "新书", confirmation), /预览已变化/);
  confirmation = (await renameComic(1, "新书")).data.confirmation;
  const v = generation();
  // 模拟逐图核对期间另一连接提交了新的进度，不能长时间挡住写入或按旧状态确认。
  const stat = fs.statSync;
  const hook = t.mock.method(fs, "statSync", (file, ...args) => {
    if (file === old.replace("旧书", "新书"))
      db.exec("UPDATE reading_progress SET revision=9 WHERE comic_id=1");
    return stat(file, ...args);
  });
  await assert.rejects(renameComic(1, "新书", confirmation), /预览已变化/);
  hook.mock.restore();
  assert.equal(one("SELECT revision FROM reading_progress").revision, 9);
  assert.equal(one("SELECT title FROM comics WHERE id=1").title, "旧书");
  assert.equal(generation(), v);
  confirmation = (await renameComic(1, "新书")).data.confirmation;
  db.exec(
    "CREATE TRIGGER fail_rename BEFORE UPDATE ON images BEGIN SELECT RAISE(ABORT,'改名失败'); END",
  );
  await assert.rejects(renameComic(1, "新书", confirmation), /改名失败/);
  assert.equal(one("SELECT cover_path FROM comics WHERE id=1").cover_path, old);
  assert.equal(generation(), v);
  db.exec("DROP TRIGGER fail_rename");
  assert.equal((await renameComic(1, "新书", confirmation)).kind, "applied");
  assert.equal(one("SELECT title FROM comics WHERE id=1").title, "新书");
  assert.equal(one("SELECT path FROM images WHERE id=1").path, "");
  assert.deepEqual(one("SELECT width,path FROM image_paths WHERE id=1"), {
    width: null,
    path: old.replace("旧书", "新书"),
  });
  assert.deepEqual(
    one(
      "SELECT revision,image_id FROM reading_progress JOIN favorites USING(comic_id) WHERE comic_id=1",
    ),
    { revision: 9, image_id: 1 },
  );
  assert.ok(generation() > v);
});

test("混合书库先拒绝写入，显式整理后沿用原索引、收藏和断点", async (t) => {
  library(t);
  const { db, one, generation } = fixture(t);
  const { organizeComic } = require("../dist/services/maintenance/organize");
  const previous = rootedBook("原书", 2);
  const chapter = previous.chapters[0];
  fs.mkdirSync(chapter.path, { recursive: true });
  for (const image of chapter.images) fs.writeFileSync(image.path, "sample");
  await seed([previous], root);
  db.exec(`INSERT INTO favorites(comic_id) VALUES(1);
    INSERT INTO reading_progress(comic_id,chapter_id,page_number,image_id,revision)
    VALUES(1,1,1,2,8)`);
  diskBook("新书");
  const before = generation();
  const run = (code) =>
    syncComics(() => scanComics(root), root, async () => {}, undefined, code);
  await assert.rejects(previewMissing(), /original/);
  await assert.rejects(run(), /original/);
  assert.equal(generation(), before);
  assert.equal(one("SELECT COUNT(*) n FROM comics").n, 1);
  assert.equal(organizeComic(previous.path, false), 0);
  const preview = await previewMissing();
  assert.deepEqual(preview.candidates, []);
  await run(preview.confirmation);
  const dir = path.join(previous.path, "original", chapter.name);
  assert.equal(one("SELECT cover_path FROM comics WHERE id=1").cover_path,
    path.join(dir, "0.jpg"));
  assert.equal(one("SELECT COUNT(*) n FROM comics WHERE deleted_at IS NULL").n, 2);
  assert.deepEqual(one(`SELECT i.id, i.path, r.chapter_id, r.revision FROM image_paths i
    JOIN reading_progress r ON i.id=r.image_id AND i.chapter_id=r.chapter_id
    JOIN favorites f ON f.comic_id=r.comic_id WHERE f.comic_id=1`), {
    id: 2, path: path.join(dir, "1.jpg"), chapter_id: 1, revision: 8,
  });
  assert.equal((await require("../dist/services/maintenance/library-health").libraryHealth()).total, 0);
});

test("同步差异覆盖新增及未变化，预览后原件变化在首次写入前中止",async t=>{
 library(t);
 const {one}=fixture(t),file=diskBook("预览样本"),rows=[];
 const preview=await previewMissing(row=>rows.push(row));
 assert.deepEqual(rows.map(r=>r.kind),["新增漫画","新增章节","新增图片"]);
 fs.appendFileSync(file,"changed");
 await assert.rejects(syncComics(()=>scanComics(root),root,async()=>{},undefined,preview.confirmation,undefined,preview.fingerprint),/变化/);
 assert.equal(one("SELECT COUNT(*) AS n FROM comics").n,0);
 const fresh=await previewMissing(()=>{});
 await syncComics(()=>scanComics(root),root,async()=>{},undefined,fresh.confirmation,undefined,fresh.fingerprint);
 const same=await previewMissing(()=>{});
 assert.equal(same.unchanged,1);
});

test("改名与排序预览不写库，关联保留 ID，过期修复拒绝执行",async t=>{
 library(t);const {db,one,generation}=fixture(t);
 const {review}=require("../dist/services/maintenance/review");
 diskBook("原书");await seed(scanComics(root),root);
 fs.renameSync(path.join(root,"原书"),path.join(root,"已改名"));
 const old=generation(),changes=[];
 diskBook("同名样本");
 const ambiguous=[];
 const blocked=await review({kind:"rename",id:1},undefined,row=>ambiguous.push(row));
 assert.equal(blocked.stamp,null);
 assert.deepEqual(ambiguous.map(row=>row.file).sort(),["同名样本","已改名"].sort());
 assert.equal(JSON.stringify(ambiguous).includes(root),false);
 fs.renameSync(path.join(root,"同名样本"),path.join(temp,"duplicate-candidate"));
 const rename=await review({kind:"rename",id:1},undefined,row=>changes.push(row));
 assert.equal(generation(),old);assert.equal(changes[0].after,"已改名/original/第1话/001.jpg");
 await review(rename.scope,rename.stamp);
 assert.equal(one("SELECT title FROM comics WHERE id=1").title,"已改名");
 await assert.rejects(review(rename.scope,rename.stamp));
 db.exec("UPDATE chapters SET sort_order=9");
 const scope={kind:"order",ids:[1]};
 const p=await review(scope);assert.ok(p.stamp);
 db.exec("UPDATE chapters SET sort_order=8");
 await assert.rejects(review(scope,p.stamp));
 const fresh=await review(scope);
 assert.equal((await review(scope,fresh.stamp)).items[0].ok,true);
 assert.equal(one("SELECT sort_order FROM chapters").sort_order,0);
 assert.equal((await review(scope)).stamp,null);
});

test("后台快照仅使用受控标识，检查损坏文件，批量删除先复核所有目标",async t=>{
 library(t);fixture(t);
 const {databaseTask,downloadSnapshot}=require("../dist/services/database/snapshots");
 const {databaseInput}=require("../dist/contracts/database");
 assert.equal(databaseInput.safeParse({operation:"database",command:{action:"delete",confirmed:true,targets:[{id:"../a",stamp:"b"}]}}).success,false);
 const check=await databaseTask({action:"check"});assert.ok(check.ok);
 const a=(await databaseTask({action:"backup",confirmed:true})).files[0];
 const data=await downloadSnapshot(a.id,a.stamp).arrayBuffer();assert.equal(data.byteLength,a.bytes);
 assert.equal((await databaseTask({action:"verify",target:a})).ok,true);
 const b=(await databaseTask({action:"backup",confirmed:true})).files.find(f=>f.id!==a.id);
 const name=path.join(temp,"."+path.basename(process.env.COMIC_DB_PATH)+".snapshots",b.id+".db");
 fs.writeFileSync(name,"损坏");
 assert.throws(()=>downloadSnapshot(b.id,b.stamp));
 await assert.rejects(databaseTask({action:"delete",confirmed:true,targets:[a,b]}));
 const list=await databaseTask({action:"list",page:1});assert.equal(list.total,2);
 assert.equal((await databaseTask({action:"verify",target:list.files.find(f=>f.id===b.id)})).ok,false);
 assert.equal((await databaseTask({action:"delete",confirmed:true,targets:list.files})).total,0);
 process.env.COMIC_DB_READ_ONLY="1";
 await assert.rejects(databaseTask({action:"backup",confirmed:true}),/只读/);
});
