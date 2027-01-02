const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const {
  initializeStorage,
  openStorage,
  backupStorage,
  bumpGeneration,
  assertPrivateFile,
} = require("../dist/db/storage");

function isolated(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "comic-storage-"));
  t.after(() =>
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }),
  );
  process.env.COMIC_MAINTENANCE_LOCK_DIR = root;
  process.env.COMIC_DB_READ_ONLY = "0";
  process.env.COMIC_ROOT = path.join(root, "books");
  return path.join(root, "comic.db");
}

test("后端启动找不到 SQLite 时提示初始化和升级前备份，不自动建库", (t) => {
  const file = isolated(t);
  fs.mkdirSync(process.env.COMIC_ROOT);
  const result = spawnSync(process.execPath, [path.resolve(__dirname, "../dist/server.js")], {
    cwd: path.dirname(file),
    env: {
      PORT: "8888",
      COMIC_ROOT: process.env.COMIC_ROOT,
      COMIC_DB_PATH: file,
      COMIC_MAINTENANCE_LOCK_DIR: path.dirname(file),
      COMIC_LOG_DIR: path.join(path.dirname(file), "logs"),
    },
    encoding: "utf8",
    timeout: 10000,
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /新库需先初始化.*升级前请停写并备份/);
  assert.ok(!fs.existsSync(file));
});

test("显式建库可重复执行，只读打开拒写，空库和不匹配的版本拒绝启动", (t) => {
  const file = isolated(t);
  assert.throws(() => openStorage(file, false));
  assert.ok(!fs.existsSync(file));
  assert.throws(
    () => assertPrivateFile(path.resolve(__dirname, "../data/scan.json")),
    /扫描快照/,
  );
  fs.writeFileSync(file, "");
  assert.throws(() => openStorage(file, true));
  assert.throws(() =>
    initializeStorage(path.join(process.env.COMIC_ROOT, "private.db")),
  );
  initializeStorage(file);
  initializeStorage(file);
  let { sqlite } = openStorage(file, true);
  assert.throws(() => bumpGeneration(sqlite));
  sqlite.close();
  sqlite = openStorage(file, false).sqlite;
  sqlite.exec("UPDATE __drizzle_migrations SET hash='broken'");
  sqlite.close();
  assert.throws(() => openStorage(file, false), /版本/);
  assert.throws(() => initializeStorage(file), /版本/);
});

test("从前两次迁移升级时保留断点原值及时间，重复执行不清空原图 ID", (t) => {
  const { DatabaseSync } = require("node:sqlite");
  const { readMigrationFiles } = require("drizzle-orm/migrator");
  const file = isolated(t);
  const old = new DatabaseSync(file);
  try {
    old.exec(
      "CREATE TABLE __drizzle_migrations(id INTEGER PRIMARY KEY, hash TEXT NOT NULL, created_at NUMERIC)",
    );
    const migrations = readMigrationFiles({
      migrationsFolder: path.resolve(__dirname, "../drizzle"),
    });
    for (const m of migrations.slice(0, 2)) {
      for (const statement of m.sql) old.exec(statement);
      old
        .prepare(
          "INSERT INTO __drizzle_migrations(hash,created_at) VALUES(?,?)",
        )
        .run(m.hash, m.folderMillis);
    }
    old.exec(`INSERT INTO library_state(id,identity) VALUES(1,'upgrade');
      INSERT INTO comics(title) VALUES('书');
      INSERT INTO chapters(comic_id,title) VALUES(1,'章');
      INSERT INTO images(chapter_id,filename,path) VALUES(1,'p.jpg','p.jpg');
      INSERT INTO reading_progress(comic_id,chapter_id,image_id,revision,updated_at)
      VALUES(1,1,1,42,'2026-01-01 00:00:00')`);
  } finally {
    old.close();
  }
  assert.throws(() => openStorage(file, false), /版本/);
  initializeStorage(file);
  initializeStorage(file);
  const { sqlite } = openStorage(file, false);
  try {
    sqlite.exec("DELETE FROM images");
    assert.deepEqual(
      { ...sqlite.prepare("SELECT * FROM reading_progress").get() },
      {
        comic_id: 1,
        chapter_id: 1,
        image_id: 1,
        page_number: 0,
        revision: 42,
        updated_at: "2026-01-01 00:00:00",
      },
    );
    assert.equal(sqlite.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
    assert.throws(
      () => sqlite.exec("UPDATE reading_progress SET chapter_id=2"),
      /FOREIGN KEY/,
    );
  } finally {
    sqlite.close();
  }
});

test("原图删除后快照保留阅读断点，恢复后同章新增图片不复用原图 ID", async (t) => {
  const file = isolated(t);
  initializeStorage(file);
  const { sqlite } = openStorage(file, false);
  try {
    sqlite.exec(`INSERT INTO comics(title) VALUES('书');
      INSERT INTO chapters(comic_id,title) VALUES(1,'章');
      INSERT INTO images(id,chapter_id,filename,path) VALUES(11,1,'旧.jpg','旧.jpg');
      INSERT INTO reading_progress(comic_id,chapter_id,image_id,page_number,revision)
      VALUES(1,1,11,0,99);
      DELETE FROM images WHERE id=11`);
  } finally {
    sqlite.close();
  }
  await backupStorage(file, file + ".bak");
  await backupStorage(file + ".bak", file + ".restore");
  const restored = openStorage(file + ".restore", false).sqlite;
  try {
    const inserted = restored
      .prepare("INSERT INTO images(chapter_id,filename,path) VALUES(1,'新.jpg','新.jpg')")
      .run();
    assert.ok(inserted.lastInsertRowid > 11);
    const progress = restored
      .prepare("SELECT image_id,page_number,revision FROM reading_progress WHERE comic_id=1")
      .get();
    assert.deepEqual({ ...progress }, { image_id: 11, page_number: 0, revision: 99 });
    assert.deepEqual(restored.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    restored.close();
  }
});

test("漫画目录的链接别名不能用于建库或备份", async (t) => {
  const file = isolated(t);
  const alias = path.join(path.dirname(file), "alias");
  fs.mkdirSync(process.env.COMIC_ROOT);
  fs.symlinkSync(process.env.COMIC_ROOT, alias, "junction");
  const dest = path.join(alias, "sub", "private.db");
  assert.throws(() => initializeStorage(dest), /漫画目录/);
  initializeStorage(file);
  await assert.rejects(backupStorage(file, dest), /漫画目录/);
  assert.ok(!fs.existsSync(dest));
});

test("WAL 有未检查点写入时备份、恢复到新文件，禁止覆盖", async (t) => {
  const file = isolated(t);
  initializeStorage(file);
  const { sqlite } = openStorage(file, false);
  try {
    sqlite.exec(
      "INSERT INTO comics(title) VALUES('测试'); INSERT INTO chapters(comic_id,title) VALUES(1,'章')",
    );
    assert.throws(() =>
      sqlite.exec(
        "INSERT INTO images(chapter_id,filename,path,page_number) VALUES(1,'a','a',-1)",
      ),
    );
    assert.throws(() =>
      sqlite.exec("INSERT INTO favorites(comic_id) VALUES(11)"),
    );
    await backupStorage(file, file + ".bak");
    await assert.rejects(backupStorage(file, file + ".bak"), /已存在/);
    sqlite.exec("DELETE FROM comics");
    await backupStorage(file + ".bak", file + ".restore");
    const restore = openStorage(file + ".restore", true);
    try {
      assert.equal(
        restore.sqlite.prepare("SELECT title FROM comics").get().title,
        "测试",
      );
    } finally {
      restore.sqlite.close();
    }
  } finally {
    sqlite.close();
  }
});
test("同章目录去重保留混合路径，旧页引用的目录不能被新目录覆盖", (t) => {
  const file = isolated(t);
  initializeStorage(file);
  const { compactChapter } = require("../dist/db/image-paths");
  const { sqlite } = openStorage(file, false);
  try {
    sqlite.exec(`INSERT INTO comics(title) VALUES('同名');
      INSERT INTO chapters(comic_id,title) VALUES(1,'章');
      INSERT INTO images(chapter_id,filename,path) VALUES
      (1,'A.jpg','library:demo/章/A.jpg'),(1,'B.jpg','/legacy/B.jpg')`);
    const { transaction } = require("../dist/db/sqlite");
    const fold = () => transaction(sqlite, () => compactChapter(sqlite, 1));
    fold();
    sqlite.exec(
      "INSERT INTO images(chapter_id,filename,path) VALUES(1,'C.jpg','/new/C.jpg')",
    );
    fold();
    assert.deepEqual(
      sqlite
        .prepare("SELECT path FROM images ORDER BY id")
        .all()
        .map((row) => row.path),
      ["", "/legacy/B.jpg", "/new/C.jpg"],
    );
    assert.deepEqual(
      sqlite
        .prepare("SELECT path FROM image_paths ORDER BY id")
        .all()
        .map((row) => row.path),
      ["library:demo/章/A.jpg", "/legacy/B.jpg", "/new/C.jpg"],
    );
  } finally {
    sqlite.close();
  }
});

test("原生连接正确处理特殊路径，写锁冲突不会误提交或改变连接配置", (t) => {
  const file = path.join(path.dirname(isolated(t)), "书库 #100%.db");
  initializeStorage(file);
  const { sqlite, db } = openStorage(file, false);
  const other = openStorage(file, false);
  try {
    assert.equal(
      sqlite.prepare("PRAGMA journal_mode").get().journal_mode,
      "wal",
    );
    assert.equal(sqlite.prepare("PRAGMA synchronous").get().synchronous, 2);
    assert.equal(sqlite.prepare("PRAGMA busy_timeout").get().timeout, 250);
    db.transaction(
      () => {
        assert.equal(sqlite.isTransaction, true);
        assert.throws(() => other.sqlite.exec("BEGIN IMMEDIATE"), {
          errcode: 5,
        });
        assert.equal(other.sqlite.isTransaction, false);
      },
      { behavior: "immediate" },
    );
    assert.equal(sqlite.isTransaction, false);
    other.sqlite.exec("BEGIN IMMEDIATE; ROLLBACK");
    assert.ok(fs.existsSync(file));
  } finally {
    other.sqlite.close();
    sqlite.close();
  }
});

test("Drizzle 与原生语句共用事务，保存点和外层回滚互不越界", (t) => {
  const file = isolated(t);
  initializeStorage(file);
  const { sqlite, db } = openStorage(file, false);
  const { comics } = require("../dist/db/schema");
  const { sql } = require("drizzle-orm");
  try {
    const titles = db.select({ name: comics.title }).from(comics).prepare();
    db.transaction((tx) => {
      tx.insert(comics).values({ title: "保留" }).run();
      assert.throws(
        () =>
          tx.transaction((inner) => {
            inner.run(sql`INSERT INTO comics(title) VALUES (${"撤销"})`);
            inner.rollback();
          }),
        /Rollback/i,
      );
      assert.deepEqual(titles.all(), [{ name: "保留" }]);
    });
    assert.throws(
      () =>
        db.transaction(() => {
          sqlite.exec("DELETE FROM comics");
          throw new Error("回滚外层");
        }),
      /回滚外层/,
    );
    assert.equal(sqlite.isTransaction, false);
    assert.deepEqual(titles.get(), { name: "保留" });
    assert.deepEqual(titles.values(), [["保留"]]);
  } finally {
    sqlite.close();
  }
});

test("原生外键错误只记录白名单代码，异常 getter 不会被读取", (t) => {
  const { DatabaseSync } = require("node:sqlite");
  const { logFailure } = require("../dist/utils/failure-log");
  const { localLog } = require("../dist/utils/local-log");
  const lines = [];
  t.mock.method(console, "error", (line) => lines.push(line));
  t.mock.method(localLog, "write", () => {});
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec("CREATE TABLE a(id INTEGER PRIMARY KEY); CREATE TABLE b(id INTEGER REFERENCES a)");
    assert.throws(() => sqlite.exec("INSERT INTO b VALUES(12)"), (error) => {
      logFailure("maintenance.write", error);
      return error.errcode === 787;
    });
    assert.equal(JSON.parse(lines[0]).code, "SQLITE_CONSTRAINT_FOREIGNKEY");
    assert.doesNotMatch(lines[0], /INSERT|FOREIGN KEY constraint failed/);
    let calls = 0;
    logFailure("maintenance.write", {
      code: "ERR_SQLITE_ERROR",
      get errcode() {
        calls++;
        return 5;
      },
    });
    assert.equal(calls, 0);
    assert.equal(JSON.parse(lines[1]).code, "UNKNOWN");
  } finally {
    sqlite.close();
  }
});
