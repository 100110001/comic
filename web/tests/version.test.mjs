import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWebVersion, checkServerVersion } from "../src/lib/version.ts";
import { apiFetch, versionEvents } from "../src/lib/api-fetch.ts";
import pkg from "../package.json" with { type: "json" };

test("业务请求始终带版本，只有 412 触发复查且不重发写入", async (t) => {
  const check = t.mock.fn();
  versionEvents.addEventListener("incompatible", check);
  t.after(() => versionEvents.removeEventListener("incompatible", check));
  let status;
  const send = t.mock.method(globalThis, "fetch", async (_, { headers }) => {
    assert.equal(headers.get("X-Comic-Version"), pkg.version);
    assert.equal(headers.get("X-Comic-Minimum-Version"), pkg.minimumSupportedVersion);
    assert.equal(headers.get("Authorization"), "Bearer test");
    return new Response(null, { status });
  });
  for (status of [200, 400, 412]) {
    const res = await apiFetch("/api/example", {
      method: "POST",
      headers: { Authorization: "Bearer test", "X-Comic-Version": "0.0.0" },
    });
    assert.equal(res.status, status);
    assert.equal(check.mock.callCount(), status === 412 ? 1 : 0);
  }
  assert.equal(send.mock.callCount(), 3);
});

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
