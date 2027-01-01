import { test } from "node:test";
import assert from "node:assert/strict";
import { readablePath, matchesRequest, requestPage, requestLink } from "../src/lib/monitor.ts";

test("原图路径只解码一次，支持明文、原编码、方法和请求 ID 搜索", () => {
  const path = "/static/" + encodeURIComponent("春日 漫画+第1話%20") + "/001.jpg";
  const record = { path, method: "GET", requestId: "AbC-123" };
  assert.equal(readablePath(record), "/static/春日 漫画+第1話%20/001.jpg");
  for (const term of ["春日", " 第1話 ", "%e6%98%a5", "get", "abc-123"])
    assert.ok(matchesRequest(record, term), term);
  assert.equal(matchesRequest(record, "不存在"), false);
  assert.ok(matchesRequest({ path, method: "GET" }, "漫画"));
});

test("新旧快照在 UTF-8 字符中途截断也保留前文，恰好达到上限时不误报", () => {
  const path = ("/static/A/" + encodeURIComponent("漫画".repeat(40))).slice(0, 512);
  assert.match(readablePath({ path }), /^\/static\/A\/[漫画]+…$/);
  assert.match(readablePath({ path, pathTruncated: true }), /^\/static\/A\/[漫画]+…$/);
  const exact = "a".repeat(512);
  assert.equal(readablePath({ path: exact }), exact);
  assert.equal(readablePath({ path: exact, pathTruncated: true }), exact + "…");
  assert.equal(readablePath({ path: "/%ZZ" }), "/%ZZ");
  for (let end = 1; end < 12; end++) {
    const cut = "/static/" + encodeURIComponent("漫画") + encodeURIComponent("📚").slice(0, end);
    assert.equal(readablePath({ path: cut, pathTruncated: true }), "/static/漫画…");
  }
  assert.equal(readablePath({ path: "/a%2Fb%0A%1B" }), "/a%2Fb%0A%1B");
});

test("明细每页 20 条，刷新后定位到仍可用的最后一页", () => {
  const list = Array.from({ length: 41 }, (_, i) => i);
  assert.deepEqual(requestPage(list, 2), { page: 2, pages: 3, rows: list.slice(20, 40) });
  assert.deepEqual(requestPage(list, 3).rows, [40]);
  assert.equal(requestPage(list.slice(0, 40), 3).page, 2);
  assert.deepEqual(requestPage([], 5), { page: 1, pages: 1, rows: [] });
});

test("异常定位只携带类别、失败状态和编码后的请求 ID，旧记录回退到分类筛选", () => {
  const link = requestLink({ category: "image", path: "/static/private", requestId: "a&b=1+#" });
  assert.equal(link, "/requests?category=image&status=failed&requestId=a%26b%3D1%2B%23#records");
  assert.equal(requestLink({ category: "api" }), "/requests?category=api&status=failed#records");
});
