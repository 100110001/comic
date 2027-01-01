const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { importDump } = require("../dist/scripts/import-sql");
const { openStorage } = require("../dist/db/storage");

function fixture(t, modern = false, { imageId = 10, next = 25 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comic-dump-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.COMIC_MAINTENANCE_LOCK_DIR = dir;
  process.env.COMIC_DB_READ_ONLY = "0";
  const src = path.join(dir, "old.sql"),
    dest = path.join(dir, "new.db");
  const lines = ["SET FOREIGN_KEY_CHECKS = 0;"];
  function table(name, cols, row, seq = "") {
    lines.push(
      "CREATE TABLE `" + name + "` (",
      ...cols.split(" ").map((c) => "`" + c + "` TEXT,"),
      ") ENGINE = InnoDB" + seq + ";",
      "INSERT INTO `" + name + "` VALUES (" + row + ");",
    );
  }
  const dt = "'2020-05-01 18:32:09'";
  table(
    "images",
    "id chapter_id filename path page_number width height created_at",
    "10, 8, '0.jpg', 'C:\\\\漫画\\\\0.jpg', 0, NULL, NULL, " + dt,
    next === null ? "" : " AUTO_INCREMENT = " + next,
  );
  table(
    "chapters",
    "id comic_id title sort_order created_at updated_at",
    "8, 7, '章节', 0, " + dt + ", " + dt,
  );
  table(
    "comics",
    "id title author description cover_path created_at updated_at source_root deleted_at",
    "7, 'a,\\'b''c', NULL, '', NULL, " + dt + ", " + dt + ", NULL, NULL",
  );
  table(
    "reading_progress",
    "comic_id chapter_id page_number updated_at" +
      (modern ? " image_id revision" : ""),
    "7, 8, 0, " + dt + (modern ? ", " + imageId + ", 99" : ""),
  );
  table("favorites", "comic_id created_at", "7, " + dt);
  table("favorite_authors", "id author created_at", "1, '作者', " + dt);
  lines.push("SET FOREIGN_KEY_CHECKS = 1;");
  fs.writeFileSync(src, lines.join("\n"));
  return { src, dest, lines };
}
for (const modern of [false, true])
  test(
    "导入六表、转义、字段顺序、自增高水位及进度 " + (modern ? "新版" : "旧版"),
    async (t) => {
      const { src, dest } = fixture(t, modern);
      const result = await importDump(src, dest);
      assert.deepEqual(await importDump(src, dest, true), result);
      await assert.rejects(importDump(src, dest), /已存在/);
      const { sqlite } = openStorage(dest, false);
      try {
        assert.equal(
          sqlite.prepare("SELECT title FROM comics").get().title,
          "a,'b'c",
        );
        assert.equal(
          sqlite.prepare("SELECT path FROM image_paths").get().path,
          "C:\\漫画\\0.jpg",
        );
        assert.deepEqual(
          { ...sqlite.prepare("SELECT revision,image_id FROM reading_progress").get() },
          { revision: modern ? 99 : 0, image_id: modern ? 10 : null },
        );
        assert.equal(
          sqlite
            .prepare(
              "INSERT INTO images(chapter_id,filename,path) VALUES(8,'1','1')",
            )
            .run().lastInsertRowid,
          25,
        );
      } finally {
        sqlite.close();
      }
      await assert.rejects(importDump(src, dest, true), /额外/);
    },
  );
test("空图片表没有自增记录时仍可导入并只读核验", async (t) => {
  const { src, dest, lines } = fixture(t, true, { next: null });
  const empty = lines.filter(
    (line) =>
      !line.startsWith("INSERT INTO `images`") &&
      !line.startsWith("INSERT INTO `reading_progress`"),
  );
  fs.writeFileSync(src, empty.join("\n"));
  const result = await importDump(src, dest);
  assert.equal(result.counts.images, 0);
  assert.equal(result.counts.reading_progress, 0);
  assert.equal(result.counts.chapters, 1);
  assert.deepEqual(await importDump(src, dest, true), result);
  const { sqlite } = openStorage(dest, true);
  try {
    assert.equal(
      sqlite
        .prepare("SELECT seq FROM sqlite_sequence WHERE name='images'")
        .get(),
      undefined,
    );
  } finally {
    sqlite.close();
  }
});

test("未提供图片自增高水位时，同章新增图片不能复用断点的失效 ID", async (t) => {
  const { src, dest } = fixture(t, true, { imageId: 11, next: null });
  const result = await importDump(src, dest);
  assert.deepEqual(await importDump(src, dest, true), result);
  const { sqlite } = openStorage(dest, false);
  try {
    const inserted = sqlite
      .prepare(
        "INSERT INTO images(chapter_id,filename,path,page_number) VALUES(8,'1.jpg','1.jpg',1)",
      )
      .run();
    assert.equal(inserted.lastInsertRowid, 12);
    assert.equal(
      sqlite.prepare("SELECT image_id FROM reading_progress").get().image_id,
      11,
    );
  } finally {
    sqlite.close();
  }
});

test("显式图片自增高水位必须大于所有历史引用，冲突时不发布新库", async (t) => {
  for (const next of [11, 15]) {
    const { src, dest } = fixture(t, true, { imageId: 15, next });
    await assert.rejects(importDump(src, dest), /图片自增高水位/);
    assert.ok(!fs.existsSync(dest));
  }
});

test("未指定自增值时，只读核对拒绝过低的图片序列，允许更高的序列", async (t) => {
  const { src, dest } = fixture(t, true, { imageId: 15, next: null });
  const result = await importDump(src, dest);
  function setSequence(seq) {
    const { sqlite } = openStorage(dest, false);
    try {
      sqlite
        .prepare("UPDATE sqlite_sequence SET seq=? WHERE name='images'")
        .run(seq);
    } finally {
      sqlite.close();
    }
  }
  setSequence(10);
  await assert.rejects(importDump(src, dest, true), /自增高水位/);
  setSequence(20);
  assert.deepEqual(await importDump(src, dest, true), result);
});

test("断点占用最后一个合法图片 ID 时可导入和核验，序列不能越界", async (t) => {
  for (const next of [null, 4294967296]) {
    const { src, dest } = fixture(t, true, { imageId: 4294967295, next });
    const result = await importDump(src, dest);
    assert.deepEqual(await importDump(src, dest, true), result);
    const { sqlite } = openStorage(dest, false);
    try {
      assert.equal(
        sqlite
          .prepare("SELECT seq FROM sqlite_sequence WHERE name='images'").get().seq,
        4294967295,
      );
      sqlite.exec(
        "UPDATE sqlite_sequence SET seq=4294967296 WHERE name='images'",
      );
    } finally {
      sqlite.close();
    }
    await assert.rejects(importDump(src, dest, true), /自增高水位/);
  }
});

test("拒绝导入超出阅读进度范围的图片主键或序列，不发布目标库", async (t) => {
  const { src, dest, lines } = fixture(t, false, { next: null });
  fs.writeFileSync(src, lines.join("\n").replace("10, 8,", "4294967296, 8,"));
  await assert.rejects(importDump(src, dest), /图片 ID/);
  assert.ok(!fs.existsSync(dest));
  const invalid = fixture(t, true, { next: 4294967297 });
  await assert.rejects(importDump(invalid.src, invalid.dest), /图片 ID/);
  assert.ok(!fs.existsSync(invalid.dest));
});

test("历史断点可保留已失效的图片 ID，清理原图时不清空引用", async (t) => {
  const { src, dest } = fixture(t, true, { imageId: 9 });
  const result = await importDump(src, dest);
  assert.deepEqual(await importDump(src, dest, true), result);
  const { sqlite } = openStorage(dest, false);
  try {
    const saved = sqlite.prepare(
      "SELECT image_id,page_number,revision FROM reading_progress",
    );
    assert.deepEqual({ ...saved.get() }, {
      image_id: 9,
      page_number: 0,
      revision: 99,
    });
    sqlite.exec(
      "UPDATE reading_progress SET image_id=10; DELETE FROM images WHERE id=10",
    );
    assert.equal(saved.get().image_id, 10);
    assert.deepEqual(sqlite.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    sqlite.close();
  }
});

test("拒绝跨章或越界图片引用，不能混同历史失效图片", async (t) => {
  const { src, dest, lines } = fixture(t, true);
  const original = lines.join("\n");
  for (const id of [0, 4294967296]) {
    fs.writeFileSync(src, original.replace(", 10, 99);", ", " + id + ", 99);"));
    await assert.rejects(importDump(src, dest));
    assert.ok(!fs.existsSync(dest));
  }
  const extra = lines
    .find((l) => l.startsWith("INSERT INTO `chapters`"))
    .replace("8, 7,", "11, 7,")
    .replace("'章节'", "'另一章'");
  const image = lines
    .find((l) => l.startsWith("INSERT INTO `images`"))
    .replace("10, 8,", "12, 11,");
  fs.writeFileSync(
    src,
    [...lines.slice(0, -1), extra, image, lines.at(-1)]
      .join("\n")
      .replace(", 10, 99);", ", 12, 99);"),
  );
  await assert.rejects(importDump(src, dest), /归属/);
  assert.ok(!fs.existsSync(dest));
});

test("拒绝截断、额外语句、重复键、越界页和孤立图片，不发布部分文件", async (t) => {
  const { src, dest, lines } = fixture(t);
  const dump = lines.join("\n");
  for (const bad of [
    lines.slice(0, -1).join("\n"),
    dump + "\nDELETE FROM comics;",
    dump.replace(
      "SET FOREIGN_KEY_CHECKS = 1;",
      lines.find((l) => l.startsWith("INSERT INTO `images`")) +
        "\nSET FOREIGN_KEY_CHECKS = 1;",
    ),
    dump.replace("7, 8, 0,", "7, 8, 2,"),
    dump.replace("10, 8,", "10, 99,"),
  ]) {
    fs.writeFileSync(src, bad);
    await assert.rejects(importDump(src, dest));
    assert.deepEqual(fs.readdirSync(path.dirname(dest)), ["old.sql"]);
  }
});
