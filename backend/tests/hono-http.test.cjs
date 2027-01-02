const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createServer } = require("node:http");
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const versionHeaders = require("./version-headers.cjs");
const { minimumSupportedVersion } = require("../package.json");

test("Hono 真实请求保留校验顺序、请求标识、维护鉴权和原图协议", async (t) => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "comic-hono-"));
  const root = path.join(temp, "books");
  mkdirSync(root);
  writeFileSync(path.join(root, "页 1.jpg"), "abcdef");
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
  t.mock.method(process, "loadEnvFile", () => {});
  Object.assign(process.env, {
    COMIC_ROOT: root,
    COMIC_DB_PATH: path.join(temp, "comic.db"),
    COMIC_MAINTENANCE_LOCK_DIR: temp,
    COMIC_LOG_DIR: path.join(temp, "logs"),
    COMIC_DB_READ_ONLY: "0",
    MAINTENANCE_TOKEN: "k".repeat(40),
  });
  const { initializeStorage, closeStorage } = require("../dist/db/storage");
  initializeStorage();
  const { app, default: listener } = require("../dist/app");
  const { requestSnapshot } = require("../dist/services/request-monitor");
  const server = createServer(listener).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const request = (path, options) =>
    fetch(base + path, {
      ...options,
      headers: {
        ...(path.startsWith("/api/") ? versionHeaders : {}),
        ...options?.headers,
      },
    });
  try {
    const incoming = {
      "X-Request-Id": "bad",
      "X-Comic-Version": "99999.0.0",
      "X-Comic-Minimum-Version": "99999.0.0",
      "Content-Type": "application/json",
    };
    const preflight = await request("/api/health", {
      method: "OPTIONS",
      headers: {
        origin: "https://example.org",
        "access-control-request-headers": "authorization",
      },
    });
    assert.equal(preflight.status, 204);
    assert.ok(preflight.headers.get("x-request-id"));
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
    assert.match(
      preflight.headers.get("access-control-allow-headers"),
      /authorization/i,
    );
    const health = await request("/api/health", { headers: incoming });
    assert.equal(health.status, 200);
    assert.match(
      health.headers.get("access-control-expose-headers"),
      /x-request-id/i,
    );
    const id = health.headers.get("x-request-id");
    assert.ok(id && id !== "bad");
    const data = (await health.json()).data;
    assert.equal(data.status, "ok");
    assert.equal(data.minimumSupportedVersion, minimumSupportedVersion);
    const ready = await request("/api/ready", { headers: incoming });
    assert.equal(ready.status, 200);
    assert.equal((await ready.json()).data.status, "ready");
    const incompatible = await request("/api/not-found", {
      method: "PUT",
      body: "{",
      headers: incoming,
    });
    assert.equal(incompatible.status, 412);
    assert.equal(incompatible.headers.get("cache-control"), "no-store");
    const headers = { "content-type": "application/json" };
    const authors = "/api/favorite-authors";
    const unrestricted = minimumSupportedVersion === "0.0.0";
    const older = Number(minimumSupportedVersion.split(".")[0]) - 1;
    const below = older >= 0 ? `${older}.0.0` : "0.0.0";
    for (const declaration of [undefined, below, minimumSupportedVersion]) {
      const response = await fetch(base + authors, {
        headers: declaration && {
          "X-Comic-Version": declaration,
          "X-Comic-Minimum-Version": "0.0.0",
        },
      });
      const allowed = unrestricted || declaration === minimumSupportedVersion;
      assert.equal(response.status, allowed ? 200 : 412);
      if (!allowed) assert.equal(response.headers.get("cache-control"), "no-store");
    }
    const partial = await fetch(base + authors, {
      headers: { "X-Comic-Version": minimumSupportedVersion },
    });
    assert.equal(partial.status, 400);
    const latin = { "Content-Type": "application/json; charset=iso-8859-1" };
    const malformed = Buffer.from('{"author":"\xff"}', "latin1");
    for (const [declaration, body, status] of [
      [incoming, JSON.stringify({ author: "不应写入" }), 412],
      [{ ...incoming, ...latin }, malformed, 412],
      [latin, "x".repeat(102401), 413],
      [latin, malformed, 415],
      [{ "Content-Type": 'application/json; Charset = "GBK"' }, "{}", 415],
      [headers, malformed, 400],
    ]) {
      const rejected = await request(authors, {
        method: "POST",
        headers: declaration,
        body,
      });
      assert.equal(rejected.status, status);
      assert.equal((await rejected.json()).data, null);
    }
    assert.deepEqual((await (await request(authors)).json()).data, []);
    const accepted = await request(authors, {
      method: "POST",
      headers: {
        "Content-Type": 'application/json; Charset = "UTF-8"',
      },
      body: JSON.stringify({ author: "作家" }),
    });
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).data.author, "作家");
    const saved = await (await request(authors)).json();
    assert.deepEqual(saved.data.map((row) => row.author), ["作家"]);
    const invalid = await request("/api/comics/1/progress", {
      method: "PUT",
      headers,
      body: '{"chapterId":1,"pageNumber":1e0}',
    });
    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).message, /pageNumber/);
    for (const query of [
      "?pageOffset=1&pageOffset=2",
      "?keyword=x&keyword=y",
      "?random=1&seed=0&seed=1",
    ]) {
      const duplicate = await request("/api/comics" + query);
      assert.equal(duplicate.status, 400);
      const row = requestSnapshot().records.find(
        (r) => r.requestId === duplicate.headers.get("x-request-id"),
      );
      assert.equal(row.route, "/api/comics");
      assert.equal(row.path, "/api/comics");
      assert.equal(row.bytes, (await duplicate.arrayBuffer()).byteLength);
    }
    // 在真实排序函数入口记录种子，缓存命中时不应再次执行排序。
    const { sqlite } = require("../dist/db/storage").getStorage();
    sqlite.exec("INSERT INTO comics(title) VALUES ('缓存样本')");
    const seeds = new Set();
    sqlite.function("comic_rank", (id, seed) => {
      seeds.add(seed);
      return id;
    });
    for (const expected of ["miss", "hit"]) {
      const response = await request("/api/comics?random=1&seed=0");
      assert.equal(response.status, 200);
      assert.equal((await response.json()).data[0].title, "缓存样本");
      assert.deepEqual([...seeds], expected === "miss" ? [0] : []);
      seeds.clear();
      const row = requestSnapshot().records.find(
        (r) => r.requestId === response.headers.get("x-request-id"),
      );
      assert.equal(row.cache, expected);
    }
    sqlite.exec("DELETE FROM comics");
    const large = await request("/api/comics/1/progress", {
      method: "PUT",
      headers,
      body: "x".repeat(102401),
    });
    assert.equal(large.status, 413);
    assert.equal((await large.json()).data, null);
    const missing = await request("/api/no-record");
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).message, "接口不存在");
    assert.equal((await app.request("/api/health")).status, 200);
    const auth = {
      ...headers,
      authorization: "Bearer " + process.env.MAINTENANCE_TOKEN,
    };
    const jobs = "/api/admin/maintenance/jobs";
    process.env.COMIC_DB_READ_ONLY = "1";
    assert.equal(
      (await request(jobs, { method: "POST", headers, body: "{}" })).status,
      401,
    );
    assert.equal(
      (await request(jobs, { method: "POST", headers: auth, body: "{}" }))
        .status,
      503,
    );
    assert.equal(
      (
        await request(jobs, {
          headers: { ...auth, origin: "https://example.org" },
        })
      ).status,
      403,
    );
    assert.equal(
      (await request(jobs, { headers: { ...auth, origin: base } })).status,
      200,
    );
    assert.equal(
      (await request("/api/comics/1/favorite", { method: "POST" })).status,
      503,
    );
    const image = "/static/" + encodeURIComponent("页 1.jpg") + "?v=abc";
    const logs = [];
    const stdout = t.mock.method(process.stdout, "write", (line) => {
      logs.push(String(line));
      return true;
    });
    const part = await request(image, { headers: { range: "bytes=2-4" } });
    const longPath = "/static/A/" + encodeURIComponent("第1話".repeat(40));
    await request(longPath + "?token=private");
    await request("/static/%0A%1B%5B31m%2B%2520");
    const last = await request("/static/%ZZ");
    stdout.mock.restore();
    const imageId = part.headers.get("x-request-id");
    const output = logs.join("");
    assert.ok(output.includes(imageId.slice(0, 8)));
    assert.match(output, /页 1\.jpg/);
    assert.match(output, /第1話.*…/);
    assert.doesNotMatch(output, /private|v=abc/);
    assert.ok(output.includes("%0A%1B[31m+%20"));
    assert.ok(output.includes("/static/%ZZ"));
    assert.ok(!output.includes(imageId));
    assert.equal(
      requestSnapshot().records.find((r) => r.requestId === imageId)
        .pathTruncated,
      false,
    );
    const row = requestSnapshot().records.find(
      (r) => r.path === longPath.slice(0, 512),
    );
    assert.equal(row.pathTruncated, true);
    // 服务停机时最多等待一秒。测试要核对整批日志，等最后一条记录落盘。
    const lastId = last.headers.get("x-request-id");
    assert.ok(lastId);
    let file;
    await t.waitFor(
      async () => {
        file = await readFile(path.join(temp, "logs/access.log"), "utf8");
        assert.ok(file.includes(lastId) && file.endsWith("\n"));
      },
      { timeout: 5000, interval: 50 },
    );
    assert.ok(file.includes(imageId));
    assert.ok(file.includes(image.split("?")[0]));
    assert.doesNotMatch(file, /private|v=abc|页 1|第1話/);
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-type"), "image/jpeg");
    assert.equal(await part.text(), "cde");
    assert.equal(part.headers.get("access-control-allow-origin"), "*");
    assert.ok(part.headers.get("x-request-id"));
    const head = await request(image, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("content-length"), "6");
    assert.equal(await head.text(), "");
    const range = await request(image, { headers: { range: "bytes=99-" } });
    assert.equal(range.status, 416);
    assert.equal((await range.json()).data, null);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    closeStorage();
    await require("../dist/utils/local-log").localLog.flush();
  }
});
