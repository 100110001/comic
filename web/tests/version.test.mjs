import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWebVersion } from "../src/lib/version.ts";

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
