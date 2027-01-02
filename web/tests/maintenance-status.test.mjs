import test from "node:test";
import assert from "node:assert/strict";
import { displayStatus, duration } from "../src/lib/maintenance-status.ts";

test("等待启动不等于执行，只有确切的混合结果才显示部分完成", () => {
  assert.equal(displayStatus({ status: "running", stage: "starting" }), "waiting");
  assert.equal(displayStatus({ status: "running", stage: "scan" }), "running");
  for (const counts of [
    null,
    undefined,
    { succeeded: 0, failed: 2 },
    { succeeded: 2, failed: 0 },
  ]) {
    assert.equal(displayStatus({ status: "failed", counts }), "failed");
  }
  const counts = { succeeded: 1, failed: 1 };
  assert.equal(displayStatus({ status: "failed", counts }), "partial");
  assert.equal(displayStatus({ status: "interrupted", counts }), "interrupted");
  assert.equal(displayStatus({ status: "finalizing", counts }), "finalizing");
});

test("执行中按当前时间计算，结束后耗时固定，时钟异常不显示负数", () => {
  const startedAt = "2026-10-01T08:00:00Z";
  const now = Date.parse(startedAt) + 62500;
  assert.equal(duration({ startedAt }, now), "1 分 2 秒");
  assert.equal(duration({ startedAt, completedAt: "2026-10-01T08:00:00.500Z" }, now), "500 毫秒");
  assert.equal(duration({ startedAt }, 0), "—");
});
