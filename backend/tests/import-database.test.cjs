const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const lockDirectory = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "comic-test-lock-"));
process.env.COMIC_MAINTENANCE_LOCK_DIR = lockDirectory;
require("node:test").after(() => fs.rmSync(lockDirectory, { recursive: true, force: true }));

function fixture({ comics = [], chapters = [], images = [], env = {}, fail } = {}) {
  const state = structuredClone({ comics, chapters, images });
  const calls = [];
  const reads = [];
  const dimensions = new Map();
  const logs = [];
  let active = 0;
  let maxActive = 0;
  let closed = 0;
  let nextId = 10000;
  async function run(sql, params = []) {
    if (typeof sql === "object") sql = sql.sql;
    calls.push({ sql, params: [...params] });
    if (fail?.(sql, params, calls)) throw new Error("数据库失败");
    if (sql === "SELECT GET_LOCK(?, 0) AS acquired") return [[{ acquired: 1 }]];
    if (sql === "SELECT id, cover_path, author FROM comics WHERE title = ?") {
      return [state.comics.filter(c => c.title.toLowerCase() === params[0].toLowerCase()).map(c => ({ ...c }))];
    }
    if (sql === "SELECT id, title, author, cover_path, source_root, deleted_at FROM comics") return [structuredClone(state.comics)];
    if (sql.startsWith("SELECT id, comic_id, title, sort_order FROM chapters")) {
      return [structuredClone(state.chapters.filter(c => params.includes(c.comic_id)))];
    }
    if (sql.includes("FROM images INNER JOIN chapters")) {
      const chapterFilter = sql.includes("AND images.chapter_id");
      const comicIds = chapterFilter ? params.slice(0, -1) : params;
      const ids = new Set(state.chapters.filter(c => comicIds.includes(c.comic_id)).map(c => c.id));
      return [structuredClone(state.images.filter(i => ids.has(i.chapter_id) && (!chapterFilter || i.chapter_id === params.at(-1))))];
    }
    if (sql.startsWith("INSERT INTO comics")) {
      const id = nextId++;
      state.comics.push({ id, title: params[0], author: params[1], cover_path: params[2], created_at: "新记录" });
      return [{ insertId: id }];
    }
    if (sql.startsWith("UPDATE comics")) {
      if (sql.includes("source_root")) {
        const row = state.comics.find(c => c.id === params[1]);
        row.source_root = params[0];
        row.deleted_at = sql.includes("deleted_at = NULL") ? null : "已删除";
        return [{}];
      }
      state.comics.find(c => c.id === params[1]).cover_path = params[0];
      return [{}];
    }
    if (sql.startsWith("INSERT INTO chapters")) {
      const id = nextId++;
      state.chapters.push({ id, comic_id: params[0], title: params[1], sort_order: params[2] });
      return [{ insertId: id }];
    }
    if (sql.startsWith("INSERT INTO images")) {
      assert.equal(params.length % 6, 0);
      assert(params.length / 6 <= 200);
      for (let p = 0; p < params.length; p += 6) {
        const [chapter_id, filename, imagePath, page_number, width, height] = params.slice(p, p + 6);
        assert(!state.images.some(i => i.chapter_id === chapter_id && i.filename === filename), "不得重复插入已有图片");
        state.images.push({ id: nextId++, chapter_id, filename, path: imagePath, page_number, width, height });
      }
      return [{}];
    }
    if (sql.startsWith("UPDATE images SET") || sql.startsWith("UPDATE chapters SET")) {
      const table = sql.startsWith("UPDATE images") ? "images" : "chapters";
      const columns = [...sql.matchAll(/(\w+) = CASE id/g)].map(m => m[1]);
      const count = params.length / (columns.length * 2 + 1);
      assert(Number.isInteger(count) && count > 0 && count <= 200);
      const ids = params.slice(-count);
      columns.forEach((column, c) => {
        for (let i = 0; i < count; i++) {
          const offset = c * count * 2 + i * 2;
          assert.equal(params[offset], ids[i]);
          const row = state[table].find(r => r.id === ids[i]);
          assert(row, "只能更新已有主键");
          row[column] = params[offset + 1];
        }
      });
      return [{}];
    }
    throw new Error("未处理 SQL: " + sql);
  }
  let snapshot;
  const conn = { execute: run, query: run, end: async () => { closed++; },
    on() {}, destroy() {},
    beginTransaction: async () => { snapshot = structuredClone(state); },
    commit: async () => { snapshot = undefined; },
    rollback: async () => { Object.assign(state, snapshot); snapshot = undefined; },
  };
  const module = { exports: {} };
  const filename = path.resolve(__dirname, "../dist/scripts/seed.js");
  vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
    module, exports: module.exports, process: { env }, setTimeout, clearTimeout,
    console: { log: text => logs.push(text) },
    require(name) {
      if (name === "mysql2/promise") return { createConnection: async () => conn };
      if (name === "dotenv") return { config() {} };
      if (name === "../utils/library-paths") return require("../dist/utils/library-paths");
      if (name === "../utils/config-input") return require("../dist/utils/config-input");
      if (name === "../utils/import-lock") return require("../dist/utils/import-lock");
      if (name === "../utils/import-presence") return require("../dist/utils/import-presence");
      if (name === "../utils/missing-confirmation") return require("../dist/utils/missing-confirmation");
      if (name === "../utils/missing-guard") return require("../dist/utils/missing-guard");
      if (name === "node:path") return path;
      if (name === "../utils/progress") return { progress() {}, done: text => logs.push(text) };
      if (name === "../utils/image-metadata") return { readImageDimensions: async imagePath => {
        reads.push(imagePath);
        maxActive = Math.max(maxActive, ++active);
        await Promise.resolve();
        active--;
        const result = dimensions.get(imagePath);
        if (result === null) throw new Error("无法读取尺寸");
        return result ?? { width: 800, height: 1200 };
      } };
      throw new Error("意外依赖: " + name);
    },
  }, { filename });
  return {
    state, calls, reads, dimensions, logs,
    seed: module.exports.seed,
    get closed() { return closed; },
    get maxActive() { return maxActive; },
    writes: () => calls.filter(c => /^(INSERT|UPDATE)/.test(c.sql)),
  };
}

test("中途补页时原图 ID 稳定，旧数组下标不再指向原图", async () => {
  const h = fixture();
  const input = book(4);
  const pages = input.chapters[0].images;
  const page = n => ({ filename: n+".jpg", path: "/book/0/"+n+".jpg" });
  pages.splice(0,4,...["001","002","004","005"].map(page));
  await h.seed([input]);
  const original = h.state.images.find(row => row.filename === "004.jpg");
  const id = original.id;
  await h.seed([input]);
  assert.equal(original.page_number,2);
  pages.splice(2,0,page("003"));
  await h.seed([input]);
  assert.equal(h.state.images.find(row=>row.id===id).page_number,3);
  assert.equal(h.state.images.find(row=>row.page_number===2).filename,"003.jpg");
});

function book(count, chapterCount = 1) {
  return { title: "漫画", author: null, path: "/book", name: "漫画",
    chapters: Array.from({ length: chapterCount }, (_, c) => ({
      name: "第" + c + "章", path: "/book/" + c,
      images: Array.from({ length: count }, (_, i) => ({ filename: i + ".jpg", path: "/book/" + c + "/" + i + ".jpg" })),
    })),
  };
}

// 四本仍在扫描中的可见存量，让缺失一本恰好占 20%，继续覆盖原软删除与回滚行为。
if(process.env.COMIC_BENCHMARK==="1")test("基线：独立样本扫描和导入",async t=>{
  const {scanComics}=require("../dist/scripts/scan");
  const root=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"comic-sample-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,"Sample","Part");
  fs.mkdirSync(dir,{recursive:true});
  for(let i=0;i<500;i++)fs.writeFileSync(path.join(dir,String(i).padStart(4,"0")+".jpg"),"");
  for(let i=0;i<5;i++){
    const h=fixture();
    const addition=path.join(dir,"0500.jpg");
    for(const kind of ["首次","不变","新增"]){
      if(kind==="新增")fs.writeFileSync(addition,"");
      const start=performance.now(), data=scanComics(root), scan=performance.now();
      await h.seed(data,root);
      const end=performance.now();
      console.log("BENCH",i,kind,(scan-start).toFixed(2),(end-scan).toFixed(2));
      assert.equal(h.state.images.length,kind==="新增"?501:500);
    }
    fs.unlinkSync(addition);
  }
});

function retainedBooks(root) {
  const comics = Array.from({ length: 4 }, (_, i) => ({
    id: 100 + i, title: `保留${i}`, author: null, cover_path: null, source_root: root, deleted_at: null,
  }));
  return { comics, input: comics.map(c => ({ ...book(0, 0), title: c.title })) };
}

test("完整同步软删除旧漫画，恢复原 ID，隔离其他库及无法归属的记录", async () => {
  const root = path.resolve("/library");
  const retained = retainedBooks(root);
  const h = fixture({ comics: [
    { id: 1, title: "旧漫画", author: null, cover_path: path.join(root, "old", "001.jpg") },
    { id: 2, title: "其他库", author: null, source_root: path.resolve("/other"), deleted_at: null },
    { id: 3, title: "未知归属", author: null, cover_path: null, deleted_at: null },
    ...retained.comics,
  ] });
  const input = [book(1), ...retained.input];
  await h.seed(input, root);
  assert.equal(h.state.comics.find(c => c.id === 1).deleted_at, "已删除");
  assert.equal(h.state.comics.find(c => c.id === 2).deleted_at, null);
  assert.equal(h.state.comics.find(c => c.id === 3).deleted_at, null);
  const snapshot = structuredClone(h.state);
  h.calls.length = 0;
  await h.seed(input, root);
  assert.deepEqual(h.state, snapshot);
  assert.equal(h.writes().length, 0);
  await h.seed([...input, { ...book(1), title: "旧漫画" }], root);
  assert.equal(h.state.comics.find(c => c.id === 1).deleted_at, null);
  assert.equal(h.state.comics.filter(c => c.title === "旧漫画").length, 1);
});

test("空扫描拒绝同步；导入失败与标记事务失败不改变原删除状态", async () => {
  const empty = fixture();
  await assert.rejects(empty.seed([], "/library"), /扫描未发现漫画/);
  assert.equal(empty.calls.length, 0);
  const old = { id: 1, title: "缺失", author: null, source_root: path.resolve("/library"), deleted_at: null };
  const retained = retainedBooks(path.resolve("/library"));
  const failed = fixture({ comics: [old, ...retained.comics], fail: sql => sql.startsWith("INSERT INTO images") });
  await assert.rejects(failed.seed([book(1), ...retained.input], "/library"), /数据库失败/);
  assert(failed.calls.some(c => c.sql.startsWith("INSERT INTO images")));
  assert.equal(failed.state.comics[0].deleted_at, null);
  assert(!failed.calls.some(c => c.sql.includes("UPDATE comics SET source_root")));
  let updates = 0;
  const rollback = fixture({ comics: [old, ...retained.comics], fail: sql => sql.includes("UPDATE comics SET source_root") && ++updates === 2 });
  await assert.rejects(rollback.seed([book(1), ...retained.input], "/library"), /数据库失败/);
  assert.equal(updates, 2);
  assert.equal(rollback.state.comics[0].deleted_at, null);
  assert.equal(rollback.closed, 1);
});

test("已扫描 ID 用于缺失判定，不因数据库标题大小写匹配而误删", async () => {
  const root = path.resolve("/library");
  const h = fixture({ comics: [{ id: 1, title: "BOOK", author: null, source_root: root, deleted_at: null }] });
  await h.seed([{ ...book(1), title: "book" }], root);
  assert.equal(h.state.comics.length, 1);
  assert.equal(h.state.comics[0].deleted_at, null);
});

test("Windows 漫画库路径大小写变化不影响缺失判定", { skip: process.platform !== "win32" }, async () => {
  const root = path.resolve("/library");
  const retained = retainedBooks(root);
  const h = fixture({ comics: [{ id: 1, title: "缺失", author: null, source_root: root.toUpperCase(), deleted_at: null }, ...retained.comics] });
  await h.seed([book(1), ...retained.input], root.toLowerCase());
  assert.equal(h.state.comics[0].deleted_at, "已删除");
});

test("401 张新图片分三批写入空尺寸，重导入零写入且不读取尺寸", async () => {
  const h = fixture();
  const input = book(401);
  await h.seed([input]);
  assert.equal(h.state.images.length, 401);
  assert.equal(h.writes().filter(c => c.sql.startsWith("INSERT INTO images")).length, 3);
  assert.equal(h.writes().filter(c => c.sql.startsWith("UPDATE images")).length, 0);
  assert(h.state.images.every(i => i.width === null && i.height === null));
  assert.equal(h.reads.length, 0);
  h.state.images[0].width = 800;
  h.state.images[0].height = 1200;
  assert.match(h.logs.at(-1), /新增漫画: 1  新增章节: 1  新增图片: 401/);
  const before = structuredClone(h.state);
  h.calls.length = 0; h.reads.length = 0;
  await h.seed([input]);
  assert.equal(h.writes().length, 0);
  assert.equal(h.reads.length, 0);
  assert.equal(h.maxActive, 0);
  assert.equal(input.chapters[0].images[0].width, 800);
  assert.equal(input.chapters[0].images[0].height, 1200);
  assert.equal(input.chapters[0].images[1].width, null);
  assert.deepEqual(h.state, before);
  assert.equal(h.closed, 2);
});

test("图片按漫画集中查询，保留缺失索引、ID与入库时间，NULL尺寸不重复写", async () => {
  const h = fixture();
  const input = book(2, 3);
  h.dimensions.set("/book/1/1.jpg", null);
  await h.seed([input]);
  h.state.comics.push({ id: 99, title: "磁盘缺失", author: null });
  h.state.images.push({ id: 88, chapter_id: h.state.chapters[0].id, filename: "旧.jpg", path: "/missing", page_number: 9 });
  const before = structuredClone(h.state);
  h.calls.length = 0; h.reads.length = 0;
  await h.seed([input]);
  assert.equal(h.calls.filter(c => c.sql.includes("FROM images INNER JOIN chapters")).length, 1);
  assert.equal(h.writes().length, 0);
  assert.equal(h.reads.length, 0);
  assert.deepEqual(h.state, before);
  assert(h.logs.some(log => log.includes("[missing]") && log.includes("磁盘缺失")));
});

test("路径变化清空尺寸，页码重排保留已知尺寸，章节重排只写变化项", async () => {
  const h = fixture();
  const input = book(3, 3);
  await h.seed([input]);
  h.state.images.forEach(image => { image.width = 800; image.height = 1200; });
  const ids = h.state.images.map(i => i.id);
  const firstChapter = h.state.chapters[0].id;
  input.chapters[0].images.reverse();
  input.chapters[0].images[1].path = "/new-path.jpg";
  h.dimensions.set("/book/0/2.jpg", { width: 600, height: 900 });
  h.dimensions.set("/new-path.jpg", null);
  [input.chapters[0], input.chapters[1]] = [input.chapters[1], input.chapters[0]];
  h.calls.length = 0;
  await h.seed([input]);
  assert.equal(h.writes().filter(c => c.sql.startsWith("INSERT")).length, 0);
  const updates = h.writes().filter(c => c.sql.startsWith("UPDATE images"));
  assert.equal(updates.length, 1);
  assert.equal(updates[0].params.length / 9, 3);
  const rows = h.state.images.filter(i => i.chapter_id === firstChapter);
  assert.deepEqual(rows.map(i => i.page_number), [2, 1, 0]);
  assert.equal(rows[1].path, "/new-path.jpg");
  assert.equal(rows[1].width, null);
  assert.equal(rows[1].height, null);
  assert.equal(rows[2].width, 800);
  assert.equal(rows[2].height, 1200);
  assert.equal(h.reads.length, 0);
  assert.deepEqual(h.state.images.map(i => i.id), ids);
  const chapterUpdate = h.writes().find(c => c.sql.startsWith("UPDATE chapters"));
  assert.equal(chapterUpdate.params.length / 3, 2);
  assert.deepEqual(h.state.chapters.map(c => c.sort_order), [1, 0, 2]);
});

test("401 条变化图片的 CASE 批次正确覆盖尾批，字符串不拼入 SQL", async () => {
  const h = fixture();
  const input = book(401);
  await h.seed([input]);
  input.chapters[0].images.forEach((img, i) => { img.path = "/new/'中文?/" + i; });
  h.calls.length = 0;
  await h.seed([input]);
  const updates = h.writes().filter(c => c.sql.startsWith("UPDATE images"));
  assert.deepEqual(updates.map(c => c.params.length / 9), [200, 200, 1]);
  assert(updates.every(c => !c.sql.includes("中文")));
  assert.deepEqual(h.state.images.map(i => i.path), input.chapters[0].images.map(i => i.path));
});

test("重复已有章节后一次读取前次写入，同名图片不重复插入", async () => {
  const h = fixture();
  const input = book(1);
  await h.seed([input]);
  input.chapters[0].images.push({ filename: "新增.jpg", path: "/first.jpg" });
  input.chapters.push({ name: "第0章", path: "/second", images: [{ filename: "新增.jpg", path: "/second.jpg" }] });
  h.calls.length = 0;
  await h.seed([input]);
  assert.equal(h.state.images.length, 2);
  const row = h.state.images.find(i => i.filename === "新增.jpg");
  assert.equal(row.path, "/second.jpg");
  assert.equal(row.page_number, 0);
  assert.equal(h.state.chapters[0].sort_order, 1);
  assert.equal(h.calls.filter(c => c.sql.includes("FROM images INNER JOIN chapters")).length, 2);
});

test("批次失败停止并关闭连接，成功批次保留且全程不探测图片", async () => {
  let inserts = 0;
  const h = fixture({ fail: sql => sql.startsWith("INSERT INTO images") && ++inserts === 2 });
  await assert.rejects(h.seed([book(401)]), /数据库失败/);
  assert.equal(h.state.images.length, 200);
  assert.equal(h.reads.length, 0);
  assert.equal(h.closed, 1);
  assert(!h.logs.some(log => log.includes("导入完成")));
});

test("章节和图片按二十本分组查询，重复漫画仍能看到前次写入", async () => {
  const h = fixture();
  const inputs = Array.from({length: 41}, (_, i) => ({...book(1), title: `漫画${i}`}));
  await h.seed(inputs);
  assert.equal(h.state.images.length, 41);
  assert.equal(h.calls.filter(c => c.sql.includes("FROM images INNER JOIN chapters")).length, 3);
  assert.equal(h.calls.filter(c => c.sql.startsWith("SELECT id, comic_id")).length, 3);
  h.calls.length = 0;
  await h.seed(inputs);
  assert.equal(h.writes().length, 0);
  const duplicate = structuredClone(inputs[0]);
  duplicate.chapters[0].images[0].path = "/changed.jpg";
  await h.seed([inputs[0], duplicate]);
  assert.equal(h.state.images.length, 41);
  assert.equal(h.state.images[0].path, "/changed.jpg");
});


test("可迁移书库换盘后重复导入保留所有 ID，不修改扫描快照，错误书库拒绝接管", async () => {
  const env = { COMIC_LIBRARY_ID: "home" };
  const h = fixture({ env });
  function input(root) {
    const comic = book(1);
    for (const chapter of comic.chapters) for (const image of chapter.images)
      image.path = path.join(root, "书 #1", chapter.name, image.filename);
    return [comic];
  }
  const root = path.resolve("first"), moved = path.resolve("second");
  const batch = input(root);
  await h.seed(batch, root);
  assert.equal(h.state.comics[0].source_root, "library:home");
  assert.equal(h.state.comics[0].cover_path, "library:home/书 #1/第0章/0.jpg");
  assert.equal(h.state.images[0].path, h.state.comics[0].cover_path);
  assert.ok(path.isAbsolute(batch[0].chapters[0].images[0].path));
  const before = structuredClone(h.state);
  const writes = h.writes().length;
  await h.seed(input(moved), moved);
  assert.deepEqual(h.state, before);
  assert.equal(h.writes().length, writes);
  env.COMIC_LIBRARY_ID = "other";
  await assert.rejects(h.seed(input(moved), moved), /书库/);
  assert.equal(h.writes().length, writes);
});

test("旧库换根后同步只改存储位置并保留原主键", async () => {
  const env = { COMIC_LIBRARY_ID: "main", COMIC_LEGACY_ROOT: "D:/old" };
  const old = "D:/old/漫画/第0章/0.jpg";
  const h = fixture({
    env,
    comics: [{id: 101, title: "漫画", author: null, cover_path: old, source_root: "D:/old", deleted_at: null}],
    chapters: [{id: 202, comic_id: 101, title: "第0章", sort_order: 0}],
    images: [{id: 303, chapter_id: 202, filename: "0.jpg", path: old, page_number: 0, width: 10, height: 10}],
  });
  const root = path.resolve("moved-library");
  const comic = book(1);
  comic.chapters[0].images[0].path = path.join(root, "漫画", "第0章", "0.jpg");
  await h.seed([comic], root);
  assert.deepEqual(h.state.comics.map(row => row.id), [101]);
  assert.deepEqual(h.state.chapters.map(row => row.id), [202]);
  assert.deepEqual(h.state.images.map(row => row.id), [303]);
  assert.equal(h.state.comics[0].source_root, "library:main");
  assert.equal(h.state.images[0].path, "library:main/漫画/第0章/0.jpg");
  assert.equal(h.state.comics[0].cover_path, h.state.images[0].path);
  assert.equal(h.state.images[0].width, null);
  assert.equal(h.state.comics[0].deleted_at, null);
  delete env.COMIC_LEGACY_ROOT;
  const before = h.writes().length;
  await h.seed([comic], root);
  assert.equal(h.writes().length, before);
});

test("可迁移路径超长时在第一条内容写入前失败", async () => {
  const h = fixture({env: {COMIC_LIBRARY_ID:"demo"}});
  const comic = book(2);
  const root = path.resolve("books");
  comic.chapters[0].images[0].path = path.join(root, "ok.jpg");
  comic.chapters[0].images[1].path = path.join(root, "x".repeat(500));
  await assert.rejects(h.seed([comic], root), /长度/);
  assert.equal(h.writes().length, 0);
});
