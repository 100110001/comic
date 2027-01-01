const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "comic-env-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(COMIC_|PORT$|MAINTENANCE_TOKEN$|IMAGE_MAX_)/i.test(key)) delete env[key];
  }
  const root = path.join(cwd, "books #1");
  fs.mkdirSync(root);
  function run(args, overrides = {}) {
    const result = spawnSync(process.execPath, args, {
      cwd,
      env: { ...env, ...overrides },
      encoding: "utf8",
      timeout: 10000,
    });
    if (result.error) throw result.error;
    return result;
  }
  return { cwd, root, run };
}

const probe = [
  "-e",
  "const { config, validateConfig } = require(process.argv[1]);" +
    "validateConfig(); console.log(JSON.stringify([config.port, config.comicRoot]));",
  require.resolve("../dist/config.js"),
];

test("没有 .env 时可完全使用进程配置，必填项校验仍生效", (t) => {
  const { root, run } = fixture(t);
  const ok = run(probe, { PORT: "8889", COMIC_ROOT: root });
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), [8889, root]);
  const missing = run(probe, { COMIC_ROOT: root });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /PORT/);
});

test("按工作目录加载 .env，保留带空格和井号的路径，进程变量优先", (t) => {
  const { cwd, root, run } = fixture(t);
  fs.writeFileSync(
    path.join(cwd, ".env"),
    "PORT=8888\r\nCOMIC_ROOT='" + root + "'\r\nMAINTENANCE_TOKEN=test-secret\r\n",
  );
  const result = run(probe, { PORT: "9000" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), [9000, root]);
  assert.doesNotMatch(result.stderr, /test-secret/);
});

test("独立版本检查在读取版本策略前加载 .env", (t) => {
  const { cwd, run } = fixture(t);
  fs.writeFileSync(
    path.join(cwd, ".env"),
    "COMIC_BACKEND_VERSION_FILE=missing.json\n",
  );
  const result = run([require.resolve("../dist/check-version.js")]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /无法读取后端版本清单/);
});
