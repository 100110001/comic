const { test } = require("node:test");
const assert = require("node:assert/strict");

const fsp = require("node:fs/promises");
const path = require("node:path");
const { library } = require("./storage/sample.cjs");
const versionHeaders = require("./version-headers.cjs");
async function fixture(t, count = 1) {
  const { root, sqlite, app } = library(t);
  sqlite.exec(`INSERT INTO comics(title) VALUES('漫画'); INSERT INTO chapters(comic_id,title) VALUES(1,'章');
 CREATE TEMP TABLE writes(n INTEGER); INSERT INTO writes VALUES(0);
 CREATE TEMP TRIGGER dimensions AFTER UPDATE OF width,height ON images WHEN OLD.width IS NULL OR OLD.height IS NULL OR NEW.width!=OLD.width OR NEW.height!=OLD.height BEGIN UPDATE writes SET n=n+1; END;`);
  let version = 1700000000;
  async function write(file, width, height) {
    const data = Buffer.alloc(16);
    data.write("GIF89a");
    data.writeUInt16LE(width, 6);
    data.writeUInt16LE(height, 8);
    await fsp.writeFile(file, data);
    await fsp.utimes(file, ++version, version);
  }
  const rows = [];
  for (let i = 0; i < count; i++) {
    const file = path.join(root, `${i}.gif`);
    await write(file, 320, 480);

    sqlite
      .prepare(
        "INSERT INTO images(chapter_id,filename,path,page_number) VALUES(1,?,?,?)",
      )
      .run(i + ".gif", file, i);
    const row = {};
    for (const field of ["path", "width", "height"])
      Object.defineProperty(row, field, {
        get: () =>
          sqlite
            .prepare("SELECT " + field + " FROM images WHERE id=?")
            .get(i + 1)[field],
        set: (value) => {
          sqlite
            .prepare("UPDATE images SET " + field + "=? WHERE id=?")
            .run(value, i + 1);
          sqlite.exec("UPDATE writes SET n=0");
        },
      });
    rows.push(row);
  }
  const state = {
    reads: 0,
    onRead: null,
    get writes() {
      return sqlite.prepare("SELECT n FROM writes").get().n;
    },
    set deleted(value) {
      sqlite
        .prepare("UPDATE comics SET deleted_at=? WHERE id=1")
        .run(value ? "2025-01-01 00:00:00" : null);
    },
  };
  // 记录实际打开图片的次数，在读完关闭后、写回数据库前模拟文件变化。
  const open = fsp.open;
  t.mock.method(fsp, "open", async (file, ...args) => {
    const handle = await open(file, ...args);
    if (typeof file !== "string" || !file.endsWith(".gif")) return handle;
    state.reads++;
    const close = handle.close.bind(handle);
    handle.close = async () => {
      await close();
      if (state.onRead) await state.onRead(file);
    };
    return handle;
  });
  return {
    rows,
    state,
    write,
    async request(expectedCode = 0, query = {}) {
      const response = await app.request(
        "/api/chapters/1/images?" + new URLSearchParams(query),
        { headers: versionHeaders },
      );
      const body = await response.json();
      assert.equal(body.code, expectedCode, JSON.stringify(body));
      return body.data;
    },
  };
}

test("阅读补齐真实图片尺寸，同名替换绕过旧缓存，未变化不再探测和写入", async (t) => {
  const h = await fixture(t);
  let data = await h.request();
  assert.equal(data[0].width, 320);
  assert.equal(h.rows[0].height, 480);
  assert.equal(h.state.reads, 1);
  await h.request();
  await h.request();
  assert.equal(h.state.reads, 1);
  assert.equal(h.state.writes, 1);
  const oldUrl = data[0].url;
  await h.write(h.rows[0].path, 640, 960);
  data = await h.request();
  assert.equal(data[0].width, 640);
  assert.equal(h.rows[0].height, 960);
  assert.notEqual(data[0].url, oldUrl);
  assert.equal(h.state.reads, 2);
  assert.equal(h.state.writes, 2);
  await h.request();
  assert.equal(h.state.reads, 2);
});

test("软删除漫画即使章节图片已有缓存也不能继续读取，恢复后可读", async (t) => {
  const h = await fixture(t);
  await h.request();
  const reads = h.state.reads;
  h.state.deleted = true;
  assert.equal(await h.request(1), null);
  assert.equal(h.state.reads, reads);
  h.state.deleted = false;
  assert.equal((await h.request()).length, 1);
});

test("既有尺寸首次使用会验证文件，但相同尺寸不重复更新数据库", async (t) => {
  const h = await fixture(t);
  h.rows[0].width = 320;
  h.rows[0].height = 480;
  const data = await h.request();
  assert.equal(data[0].width, 320);
  assert.equal(h.state.reads, 1);
  assert.equal(h.state.writes, 0);
});

test("读取期间文件变化或数据库路径变化，不回写过期尺寸", async (t) => {
  const h = await fixture(t);
  h.state.onRead = (file) => h.write(file, 640, 960);
  let data = await h.request();
  assert.equal(data[0].width, null);
  assert.equal(h.state.writes, 0);
  h.state.onRead = () => {
    h.rows[0].path += ".moved";
  };
  data = await h.request();
  assert.equal(data[0].width, null);
  assert.equal(h.state.writes, 0);
});

test("大章节先返回前十六张尺寸，其余后台补齐，下一次读取获得完整尺寸", async (t) => {
  const h = await fixture(t, 20);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  h.state.onRead = async (file) => {
    if (Number(path.basename(file, ".gif")) >= 16) await gate;
  };
  const first = await h.request();
  assert.equal(first.filter((image) => image.width === 320).length, 16);
  release();
  for (
    let attempt = 0;
    attempt < 200 && h.rows.some((row) => row.width == null);
    attempt++
  )
    await new Promise((resolve) => setTimeout(resolve, 5));
  assert(h.rows.every((row) => row.width === 320));
  const second = await h.request();
  assert(second.every((image) => image.width === 320));
  assert.equal(h.state.reads, 20);
});

test("定向补齐只读取请求窗口并写入数据库，不污染整章缓存", async (t) => {
  const h = await fixture(t, 24);
  const data = await h.request(0, { dimensions: "20,21" });
  assert.deepEqual(
    data.map((image) => image.id),
    [20, 21],
  );
  assert.equal(h.state.reads, 2);
  assert.equal(h.rows[19].width, 320);
  assert.equal(h.rows[0].width, null);
  assert.equal((await h.request()).length, 24);
});

test("定向补齐拒绝重复、越界和过大窗口", async (t) => {
  const h = await fixture(t, 24);
  for (const dimensions of [
    "1,1",
    "25",
    Array.from({ length: 12 }, (_, i) => i + 1).join(","),
  ]) {
    await h.request(1, { dimensions });
  }
  assert.equal(h.state.reads, 0);
});

test("相对路径在当前根读取，补尺寸按数据库原值比较", async (t) => {
  const h = await fixture(t);
  h.rows[0].path = "library:fixture/0.gif";
  const data = await h.request();
  assert.match(data[0].url, /^\/static\/0\.gif\?v=/);
  assert.equal(h.rows[0].width, 320);
  assert.equal(h.rows[0].path, "library:fixture/0.gif");
});
