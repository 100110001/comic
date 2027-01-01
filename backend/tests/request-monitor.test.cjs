const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { test } = require("node:test");
const {
  observeRequests,
  requestSnapshot,
} = require("../dist/services/request-monitor");

test("请求记录循环覆盖后仍按完成顺序倒排，累计统计和既有快照不受淘汰影响", () => {
  assert.deepEqual(requestSnapshot().records, []);
  let retained;
  for (let id = 1; id <= 1001; id++) {
    const response = Object.assign(new EventEmitter(), {
      writableFinished: true,
      statusCode: 200,
      getHeader: () => "10",
    });
    observeRequests(
      {
        req: { method: "GET" },
        env: { incoming: { url: `/api/comics/${id}` }, outgoing: response },
        get: (key) => (key === "requestId" ? `fixture-${id}` : undefined),
      },
      () => {},
    );
    response.emit("finish");
    response.emit("close");
    if ([1, 499, 500, 501, 1000, 1001].includes(id)) {
      const snapshot = requestSnapshot();
      assert.deepEqual(
        snapshot.records.map((entry) => entry.id),
        Array.from({ length: Math.min(id, 500) }, (_, index) => id - index),
      );
      assert.equal(snapshot.total, id);
      assert.equal(snapshot.records[0].requestId, `fixture-${id}`);
      assert.equal(snapshot.totals.api.requests, id);
      assert.equal(snapshot.totals.api.bytes, id * 10);
      // 路由汇总只取保留窗口，未知路径不按不同漫画 ID 建分组。
      assert.equal(snapshot.routes.length, 1);
      assert.equal(snapshot.routes[0].route, "未匹配路由");
      assert.equal(snapshot.routes[0].requests, Math.min(id, 500));
      if (id === 500) retained = snapshot.records;
    }
  }
  assert.equal(retained.length, 500);
  assert.equal(retained[0].id, 500);
  assert.equal(retained[499].id, 1);
});

test("接口耗时分组区分类别和方法，P95采用最近秩且失败包含中断", () => {
  const { summarizeRouteTimings } = require("../dist/utils/route-timing");
  const base = {
    category: "api",
    method: "GET",
    route: "/api/comics/:id",
    elapsedMs: 0,
    status: 200,
    aborted: false,
  };
  const records = Array.from({ length: 20 }, (_, i) => ({
    ...base,
    elapsedMs: i + 1,
    status: i === 0 ? 500 : i === 1 ? 0 : 200,
    aborted: i === 1,
  }));
  const result = summarizeRouteTimings([
    ...records,
    { ...base, method: "HEAD", elapsedMs: 50 },
    { ...base, category: "image", elapsedMs: 100 },
  ]);
  assert.equal(result.length, 3);
  assert.deepEqual(
    result.map((r) => r.p95Ms),
    [100, 50, 19],
  );
  assert.deepEqual(result[2], {
    category: "api",
    method: "GET",
    route: "/api/comics/:id",
    failed: 2,
    aborted: 1,
    requests: 20,
    averageMs: 10.5,
    p95Ms: 19,
    maxMs: 20,
  });
  assert.deepEqual(summarizeRouteTimings([]), []);
  assert.equal(records[0].elapsedMs, 1);
});
