const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const lockDirectory = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "comic-test-lock-"));
process.env.COMIC_MAINTENANCE_LOCK_DIR = lockDirectory;
require("node:test").after(() => fs.rmSync(lockDirectory, { recursive: true, force: true }));
const { createRequire } = require("node:module");
const knex = require("knex");

// 使用真实查询构造器和路由回调，执行仅返回夹具数据。
function fixture(moduleName, firstRows = {}) {
  const builder = knex({ client: "mysql2" });
  const queries = [];
  const handlers = new Map();
  const db = table => {
    const query = builder(table);
    query.then = (resolve, reject) => {
      const sql = query.toSQL();
      queries.push(sql);
      const result = sql.method === "first" ? (sql.sql.startsWith("select count(distinct") ? { total: 0 } : firstRows[table]) :
        sql.sql.includes("`deleted_at` is not null") ? [{ id: 99 }] : [];
      return Promise.resolve(result).then(resolve, reject);
    };
    return query;
  };
  db.raw = builder.raw.bind(builder);
  db.transaction = async work => work(db);
  const router = Object.fromEntries(["get", "post", "put", "delete"].map(method => [
    method, (route, ...callbacks) => handlers.set(`${method} ${route}`, callbacks),
  ]));
  const filename = path.resolve(__dirname, `../dist/routes/${moduleName}.js`);
  const modules = new Map();
  function loadModule(filename) {
    if (modules.has(filename)) return modules.get(filename).exports;
    const originalRequire = createRequire(filename);
    const module = { exports: {} };
    modules.set(filename, module);
    vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
      exports: module.exports, module, console,
      require(name) {
        if (name === "express") return { Router: () => router };
        if (name === "../db/knex") return { db };
        if (name === "../db/redis") return { invalidateApiCache: async () => {} };
        if (name === "../config") return { config: {} };
        if (["../services/comic-directory", "./comic-directory"].includes(name)) return {};
        if (name === "../middleware/api-cache") return { cacheResponse: () => (_req, _res, next) => next() };
        if (["../services/comics", "./comics", "../controllers/comics", "../services/mine", "../controllers/mine", "../services/favorite-authors", "../controllers/favorite-authors"].includes(name))
          return loadModule(originalRequire.resolve(name));
        return originalRequire(name);
      },
    }, { filename });
    return module.exports;
  }
  loadModule(filename);
  return {
    queries,
    async request(key, body = {},query={}) {
      let response, status = 200;
      const req = { params: { id: "99" }, query, body, route: { path: key.slice(key.indexOf(" ") + 1) } };
      const res = {
        locals: {},
        setHeader() {},
        status(value) { status = value; return this; },
        json(value) { response = value; },
      };
      const callbacks = handlers.get(key);
      assert(callbacks, key);
      for (const callback of callbacks) {
        let continued = false;
        await callback(req, res, () => { continued = true; });
        if (!continued) break;
      }
      return { response, status };
    },
  };
}

test("旧详情、打开目录、收藏与进度入口拒绝软删除漫画且不写数据", async () => {
  const h = fixture("comics");
  for (const key of ["get /:id", "post /:id/open-directory", "post /:id/favorite", "delete /:id/favorite", "put /:id/progress", "get /:id/progress"]) {
    h.queries.length = 0;
    const result = await h.request(key, { chapterId: 1, pageNumber: 2 });
    assert.equal(result.status, 404, key);
    assert.equal(h.queries.length, 1, key);
    assert.match(h.queries[0].sql, /`(?:comics\.)?deleted_at` is null|`comics`\.`deleted_at` is null/);
    assert(!h.queries.some(q => /^(insert|update|delete)/i.test(q.sql)));
  }
  h.queries.length = 0;
  assert.equal((await h.request("get /random")).status, 200);
  assert.match(h.queries[0].sql, /`comics`\.`deleted_at` is null/);
});

test("补页后进度按图片的当前下标入库，回传原请求下标，拒绝跨章或版本冲突", async () => {
  const rows = {comics:{id:99}, chapters:{id:5}, images:{page_number:3}, reading_progress:{revision:7}};
  const h=fixture("comics",rows);
  const put=body=>h.request("put /:id/progress",{chapterId:5,pageNumber:2,expectedRevision:7,...body});
  const saved=await put({imageId:4});
  assert.equal(saved.status,200);
  assert.equal(saved.response.data.requestedPageNumber,2);
  assert.equal(saved.response.data.pageNumber,3);
  assert.equal(saved.response.data.imageId,4);
  assert.equal(saved.response.data.revision,8);
  assert(h.queries.some(q=>/from `images`.*`chapter_id`.*for update/.test(q.sql)));
  assert.equal((await put({expectedRevision:6})).status,409);
  delete rows.images;
  assert.equal((await put({imageId:4})).status,404);
  assert.equal((await put({imageId:0})).status,400);
  const legacy=await put({});
  assert.equal(legacy.response.data.imageId,null);
  assert.equal(legacy.response.data.pageNumber,2);
  assert.equal(h.queries.filter(q=>q.method==="insert").length,2);
});

test("新章时间与漫画 ID 稳定排序，作者精确约束列表和总数",async()=>{
 const h=fixture("comics");
 const {status}=await h.request("get /",{},{sort:"updated",author:"张三"});
 assert.equal(status,200);
 assert.equal(h.queries.length,2);
 for(const q of h.queries)assert.match(q.sql,/BINARY comics.author = BINARY/);
 assert.match(h.queries[1].sql,/MAX\(chapters.created_at\).*order by `latest_chapter_at` desc, `comics`\.`id` desc/i);
});

test("最近阅读隐藏删除漫画并附带删除 ID，收藏查询保持过滤", async () => {
  const h = fixture("mine");
  const result = await h.request("get /recent");
  assert.equal(result.status, 200);
  assert.deepEqual(Array.from(result.response.deletedComicIds), [99]);
  assert.match(h.queries[0].sql, /`c`\.`deleted_at` is null/);
  await h.request("get /favorites");
  assert.match(h.queries.at(-1).sql, /`comics`\.`deleted_at` is null/);
});

test("作者作品数只统计可见漫画，LEFT JOIN 保留零作品的收藏作者", async () => {
  const h = fixture("favorite-authors");
  await h.request("get /");
  assert.match(h.queries[0].sql, /left join `comics` as `c` on BINARY c\.author = BINARY fa\.author and `c`\.`deleted_at` is null/);
  assert.doesNotMatch(h.queries[0].sql, /where/);
});

test("旧数据库幂等补充软删除及进度版本字段，迁移失败也释放连接", async () => {
  const columns = new Set();
  const statements = [];
  let closed = 0;
  let fail = false;
  const environment = {};
  const filename = path.resolve(__dirname, "../dist/db/init.js");
  const module = { exports: {} };
  const conn = {
    async query(sql) {
      if (typeof sql === "object") sql = sql.sql;
      statements.push(sql);
      if (sql === "SELECT GET_LOCK(?, 0) AS acquired") return [[{ acquired: 1 }]];
      if (fail) throw new Error("迁移失败");
      const match = sql.match(/ADD COLUMN (\w+)/);
      if (match) columns.add(match[1]);
      return [[]];
    },
    async execute(sql, params) {
      if (sql.includes("COLLATION_NAME")) return [[{ collation_name: statements.some(s => s.startsWith("ALTER TABLE favorite_authors")) ? "utf8mb4_bin" : "utf8mb4_unicode_ci" }]];
      return [[{ cnt: sql.includes("COLUMNS") ? Number(columns.has(params[0])) : 1 }]];
    },
    async end() { closed++; },
    on() {}, destroy() {},
  };
  const isolatedRequire = name => {
    if (name === "mysql2/promise") return { createConnection: async () => conn, escapeId: require("mysql2/promise").escapeId };
    if (name === "dotenv") return { config() {} };
    if (name === "../utils/config-input") return require("../dist/utils/config-input");
    if (name === "../utils/import-lock") return require("../dist/utils/import-lock");
    if (name === "../utils/failure-log") return require("../dist/utils/failure-log");
    if (name === "../utils/local-log") return require("../dist/utils/local-log");
    if (name === "fs") return { readFileSync: () => fs.readFileSync(path.resolve(__dirname, "../src/db/schema.sql"), "utf8") };
    if (name === "path") return path;
    throw new Error(name);
  };
  vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
    exports: module.exports, module, __dirname: path.dirname(filename),
    process: { env: environment }, console: { log() {} }, require: isolatedRequire,
  }, { filename });
  await module.exports.init();
  await module.exports.init();
  assert.equal(statements.filter(sql => sql.startsWith("ALTER TABLE favorite_authors") && sql.includes("utf8mb4_bin")).length, 1);
  assert.deepEqual([...columns].sort(), ["deleted_at", "image_id", "revision", "source_root"]);
  assert.equal(statements.filter(sql => sql.includes("ADD COLUMN")).length, 4);
  assert.equal(statements.filter(sql => sql === "ALTER TABLE reading_progress ADD COLUMN revision INT UNSIGNED NOT NULL DEFAULT 0").length, 1);
  assert(!statements.some(sql => sql.replace(/--[^\n]*/g, "").split(";").some(statement => /^\s*(DROP|TRUNCATE|DELETE)\b/i.test(statement))));
  fail = true;
  await assert.rejects(module.exports.init(), /迁移失败/);
  assert.equal(closed, 3);
  fail = false;
  statements.length = 0;
  environment.DB_NAME = "isolated.test`name";
  await module.exports.init();
  assert(statements.includes("USE `isolated.test``name`"));
  assert(statements.includes("CREATE DATABASE IF NOT EXISTS `isolated.test``name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"));
  assert(!statements.some(sql => /USE comic;/.test(sql)));
  assert.equal(statements[0], "SELECT GET_LOCK(?, 0) AS acquired");
  environment.DB_NAME = "";
  const count = statements.length;
  await assert.rejects(module.exports.init(), /DB_NAME/);
  assert.equal(statements.length, count);
});
