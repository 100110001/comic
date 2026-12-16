import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWebVersion, checkServerVersion } from "../src/lib/version.ts";

test("管理端按数字比较版本，只有低于最低版本的页面必须刷新", () => {
  const policy = { latestVersion: "2.0.0", minimumSupportedVersion: "1.2.10" };
  assert.deepEqual(checkWebVersion("1.2.9", policy), { latest: "2.0.0", required: true });
  assert.deepEqual(checkWebVersion("1.2.10", policy), { latest: "2.0.0", required: false });
  assert.equal(checkWebVersion("2.0.0", policy), null);
  assert.equal(checkWebVersion("2.1.0", policy), null);
  for (const invalid of [
    null,
    {},
    { ...policy, latestVersion: "1.0.0" },
    { ...policy, latestVersion: "02.0.0" },
  ])
    assert.throws(() => checkWebVersion("1.0.0", invalid));
});

test("管理端双向兼容、历史服务和异常响应", () => {
  const data = { status: "ok", version: "1.2.10", minimumSupportedVersion: "1.2.3" };
  assert.equal(checkServerVersion("1.2.3", "1.2.2", data), "");
  assert.match(checkServerVersion("1.2.2", "0.0.0", data), /更新管理端/);
  assert.match(checkServerVersion("2.0.0", "1.2.11", data), /升级后端/);
  assert.equal(checkServerVersion("2.0.0", "0.0.0", { status: "ok" }), "");
  assert.match(checkServerVersion("2.0.0", "1.0.0", { status: "ok" }), /升级后端/);
  assert.throws(() => checkServerVersion("1.0.0", "0.0.0", { ...data, version: "broken" }));
});
