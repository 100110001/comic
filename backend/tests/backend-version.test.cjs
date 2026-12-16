const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");
const { checkBackendVersion } = require("../dist/utils/backend-version");
const { version } = require("../package.json");

test("后端启动按本地清单区分升级建议、最低版本与配置故障", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "comic-version-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "version.json");
  const next = Number(version.split(".")[0]) + 1 + ".0.0";
  function set(latestVersion, minimumSupportedVersion) {
    writeFileSync(
      file,
      JSON.stringify({ latestVersion, minimumSupportedVersion }),
    );
  }
  assert.throws(() => checkBackendVersion(file), /无法读取/);
  set(version, version);
  assert.equal(checkBackendVersion(file), null);
  set(next, version);
  assert.match(checkBackendVersion(file), /继续启动/);
  set(version, next);
  assert.throws(() => checkBackendVersion(file), /超过/);
  set("01.0.0", "0.0.0");
  assert.throws(() => checkBackendVersion(file), /稳定版本/);
  set(next, next);
  const result = spawnSync(
    process.execPath,
    [require.resolve("../dist/check-version")],
    {
      cwd: dir,
      env: { ...process.env, COMIC_BACKEND_VERSION_FILE: file },
      encoding: "utf8",
      timeout: 5000,
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /升级后再启动/);
});

test("双向最低版本按数值比较，未声明版本的旧客户端仅在过渡期可用", () => {
  const {
    clientCompatibility: check,
  } = require("../dist/utils/backend-version");
  assert.equal(check(undefined, undefined, "0.0.0"), null);
  assert.match(check(undefined, undefined, "1.0.0"), /升级客户端/);
  assert.match(check("1.2.9", "0.0.0", "1.2.10"), /升级客户端/);
  assert.equal(check("1.2.10", "0.0.0", "1.2.10"), null);
  assert.match(check("999999.0.0", "999999.0.0", "1.2.10"), /升级后端/);
  assert.throws(() => check("1.0.0", "1.0.1"));
  assert.throws(() => check("v1", undefined));
});

test("版本中间件在写入前拒绝不兼容请求，保留探测和文件入口", async (t) => {
  const app = require("express")();
  const { versionCheck } = require("../dist/middleware/version");
  let writes = 0;
  app.use("/api", versionCheck);
  app.get(/.*/, (_, res) => res.sendStatus(200));
  app.post("/api/write", (_, res) => {
    writes++;
    res.sendStatus(200);
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const headers = {
    "X-Comic-Version": "999999.0.0",
    "X-Comic-Minimum-Version": "999999.0.0",
  };
  for (const path of ["health", "ready", "super-resolution/files/abc"])
    assert.equal((await fetch(base + path, { headers })).status, 200);
  const result = await fetch(base + "write", { headers, method: "POST" });
  assert.equal(result.status, 412);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.equal(writes, 0);
  assert.equal(
    (
      await fetch(base + "write", {
        headers: {
          "X-Comic-Version": version,
          "X-Comic-Minimum-Version": "0.0.0",
        },
        method: "POST",
      })
    ).status,
    200,
  );
  assert.equal(writes, 1);
});
