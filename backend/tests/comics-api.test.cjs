const http = require("node:http");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { library } = require("./storage/sample.cjs");
const versionHeaders = require("./version-headers.cjs");

const personalLibrary = `INSERT INTO comics(title,author) VALUES('新书','Jun'),('旧书','Jun'),('另一部','jun');
 UPDATE comics SET deleted_at=CURRENT_TIMESTAMP WHERE id=2;
 INSERT INTO chapters(comic_id,title) VALUES(1,'章节'),(2,'章节');
 INSERT INTO images(chapter_id,filename,path,page_number) VALUES(1,'a','a',0),(1,'b','b',1),(1,'c','c',2),(1,'d','d',3),(2,'a','a',0);
 INSERT INTO reading_progress(comic_id,chapter_id) VALUES(2,2);
 INSERT INTO favorites(comic_id) VALUES(2);
 INSERT INTO favorite_authors(author) VALUES('Jun'),('零作品');`;

function fixture(t, seed = personalLibrary) {
  const { sqlite, app } = library(t);
  sqlite.exec(seed);
  const req = async (path, method = "GET", body) => {
    const r = await app.request("/api/" + path, {
      method,
      headers: { ...versionHeaders, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      ...(await r.json()),
      status: r.status,
      cache: r.headers.get("cache-control"),
    };
  };
  return { sqlite, req };
}

test("标题、最近入库、章节更新、精确作者和稳定随机翻页共用可见条件", async (t) => {
  const { req, sqlite } = fixture(t, `INSERT INTO comics(title,author,created_at) VALUES
 ('漫画B','小明','2020-01-01 12:00:00'),('漫画A','小明','2020-01-01 12:00:00'),
 ('漫画C','Alice','2021-05-01 01:02:03'),('漫画D','alice','2021-06-01 00:00:00'),
 ('漫画E','小明','2020-01-01 00:00:00');
 UPDATE comics SET deleted_at=CURRENT_TIMESTAMP WHERE id=5;
 INSERT INTO chapters(comic_id,title,created_at) VALUES (1,'新','2023-02-01 00:00:00'),(2,'旧','2022-03-01 00:00:00');
 INSERT INTO images(chapter_id,filename,path) VALUES(1,'a','foo'),(1,'b','bar');`);
  async function list(params = "") {
    const body = await req("comics?" + params);
    assert.equal(body.status, 200, JSON.stringify(body));
    return { ...body, ids: body.data.map((r) => r.id) };
  }
  const recent = await list("sort=recent&keyword=漫画&pageOffset=2&pageSize=2");
  assert.deepEqual(recent.ids, [2, 1]);
  assert.equal(recent.total, 4);
  assert.equal(recent.data[1].imageCount, 2);
  assert.equal(recent.data[1].chapterCount, 1);
  sqlite.exec(`UPDATE images SET page_number=2 WHERE filename='a';
  UPDATE images SET path='library:fixture/Book/01/first page.jpg' WHERE filename='b';`);
  const detail = await req("comics/1");
  assert.equal(detail.data.chapters[0].imageCount, 2);
  assert.equal(
    detail.data.chapters[0].previewUrl,
    "/static/Book/01/first%20page.jpg",
  );
  const empty = await req("comics/2");
  assert.equal(empty.data.chapters[0].imageCount, 0);
  assert.equal(empty.data.chapters[0].previewUrl, null);
  assert.deepEqual((await list("keyword=漫画")).ids, [2, 1, 3, 4]);
  assert.deepEqual((await list("sort=updated&author=小明")).ids, [1, 2]);
  assert.deepEqual((await list("author=Alice")).ids, [3]);
  assert.equal((await list("author=alice")).total, 1);
  assert.deepEqual((await list("keyword=%25A")).ids, [2, 3, 4]);
  for (const seed of ["0", "-2", "9007199254740991"]) {
    const q = "random=1&seed=" + seed;
    const all = await list(q);
    const first = await list(q + "&pageSize=2");
    const next = await list(q + "&pageSize=2&pageOffset=2");
    assert.deepEqual([...first.ids, ...next.ids], all.ids);
    assert.equal(new Set(all.ids).size, 4);
  }
});

test("软删除禁止访问、写入、打开目录，最近阅读返回已删除 ID", async (t) => {
  const { req, sqlite } = fixture(t);
  for (const [route, method] of [
    ["", "GET"],
    ["/open-directory", "POST"],
    ["/favorite", "POST"],
    ["/favorite", "DELETE"],
    ["/progress", "GET"],
    ["/progress", "PUT"],
  ]) {
    assert.equal(
      (
        await req(
          "comics/2" + route,
          method,
          method === "PUT" ? { chapterId: 2, pageNumber: 0 } : undefined,
        )
      ).status,
      404,
    );
  }
  assert.equal((await req("chapters/2/images")).status, 404);
  assert.deepEqual((await req("mine/recent")).deletedComicIds, [2]);
  assert.deepEqual((await req("mine/favorites")).data, []);
  assert.deepEqual(
    (await req("comics/random")).data.map((b) => b.id).sort(),
    [1, 3],
  );
  assert.deepEqual(
    sqlite.prepare("SELECT comic_id FROM reading_progress").all().map(row => row.comic_id),
    [2],
  );
  assert.equal(
    sqlite.prepare("SELECT count(*) AS n FROM favorites").get().n,
    1,
  );
});

test("最近阅读只统计前十部的全书话数和页数，保留完整历史和顺序", async (t) => {
  const { req } = fixture(t, `
    WITH RECURSIVE ids(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM ids WHERE n<11)
    INSERT INTO comics(id,title) SELECT n,'书'||n FROM ids;
    INSERT INTO chapters(id,comic_id,title) SELECT id,id,'第一话' FROM comics;
    INSERT INTO chapters(comic_id,title) VALUES(11,'第二话');
    INSERT INTO images(chapter_id,filename,path) VALUES(11,'a','a'),(12,'b','b');
    INSERT INTO reading_progress(comic_id,chapter_id) SELECT id,id FROM comics;
  `);
  const { data } = await req("mine/recent");
  assert.deepEqual(data.map((row) => row.id), [11,10,9,8,7,6,5,4,3,2,1]);
  assert.equal(data[0].chapterCount, 2);
  assert.equal(data[0].imageCount, 2);
  assert.equal(data[9].chapterCount, 1);
  assert.equal(data[9].imageCount, 0);
  assert.equal(data[10].chapterCount, null);
  assert.equal(data[10].imageCount, null);
});

test("首次竞争一次成功一次冲突，承接补页后身份，回滚不改版本，旧格式清空图片", async (t) => {
  const { req, sqlite } = fixture(t);
  const get = () => req("comics/1/progress");
  const put = (body) =>
    req("comics/1/progress", "PUT", { chapterId: 1, pageNumber: 2, ...body });
  const empty = await get();
  assert.equal(empty.cache, "no-store");
  assert.equal(empty.data.revision, 0);
  const results = await Promise.all(
    [0, 0].map((expectedRevision) => put({ expectedRevision, imageId: 4 })),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal(
    results.find((r) => r.status === 200).data.requestedPageNumber,
    2,
  );
  assert.deepEqual((await get()).data.position, {
    chapterId: 1,
    imageId: 4,
    pageNumber: 3,
  });
  assert.equal((await put({ imageId: 5 })).status, 404);
  assert.equal((await put({ chapterId: 2 })).status, 404);
  assert.equal((await put({ imageId: 0 })).status, 400);
  assert.equal((await get()).data.revision, 1);
  const saved = await put({});
  assert.equal(saved.data.revision, 2);
  assert.equal(saved.data.imageId, null);
  const recent = (await req("mine/recent")).data[0];
  const detail = (await req("comics/1")).data;
  assert.equal(recent.pageNumber, 2);
  assert.equal(recent.chapterCount, detail.chapterCount);
  assert.equal(recent.imageCount, detail.imageCount);
  sqlite.exec(
    "UPDATE reading_progress SET revision=4294967295 WHERE comic_id=1",
  );
  assert.equal((await put({})).status, 409);
  assert.equal((await get()).data.revision, 4294967295);
});

test("进度接口接受最大图片 ID，越界请求不会覆盖已保存的断点", async (t) => {
  const { req, sqlite } = fixture(t);
  sqlite.exec("UPDATE images SET id=4294967295 WHERE id=4");
  const put = (imageId) =>
    req("comics/1/progress", "PUT", { chapterId: 1, pageNumber: 3, imageId });
  assert.equal((await put(4294967295)).status, 200);
  assert.equal((await put(4294967296)).status, 400);
  const { data } = await req("comics/1/progress");
  assert.equal(data.position.imageId, 4294967295);
  assert.equal(data.revision, 1);
});

test("收藏增删失效列表和详情，收藏作者按名字精确计数并保留零作品", async (t) => {
  const { req } = fixture(t);
  const detail = () => req("comics/1");
  assert.equal((await detail()).data.favorited, false);
  for (const method of ["POST", "DELETE"]) {
    assert.equal((await req("comics/1/favorite", method)).status, 200);
    assert.equal((await detail()).data.favorited, method === "POST");
    assert.equal(
      (await req("mine/favorites")).data.length,
      method === "POST" ? 1 : 0,
    );
  }
  const authors = (await req("favorite-authors")).data;
  assert.deepEqual(
    Object.fromEntries(authors.map((r) => [r.author, r.comicCount])),
    { Jun: 1, 零作品: 0 },
  );
  assert.equal(
    (await req("favorite-authors", "DELETE", { author: "Jun" })).status,
    200,
  );
  assert.equal((await detail()).data.authorFavorited, false);
  assert.equal(
    (await req("favorite-authors", "POST", { author: "Jun" })).status,
    200,
  );
  assert.equal((await detail()).data.authorFavorited, true);
});

test("真实 HTTP 空 DELETE 可取消收藏，分块正文仍按实际字节数限制", async (t) => {
  const { req } = fixture(t);
  const server = http.createServer(require("../dist/app").default);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  function send(method, path, parts = []) {
    const options = {
      host: "127.0.0.1",
      port: server.address().port,
      method,
      path: "/api/" + path,
      headers: parts.length
        ? { ...versionHeaders, "Transfer-Encoding": "chunked", "Content-Type": "application/json" }
        : versionHeaders,
    };
    return new Promise((resolve, reject) => {
      const request = http.request(options, (response) => {
        response.resume();
        response.once("end", () => resolve(response.statusCode));
        response.once("error", reject);
      });
      request.once("error", reject);
      for (const part of parts) request.write(part);
      request.end();
    });
  }

  const path = "comics/1/favorite";
  assert.equal((await req(path, "POST")).status, 200);
  assert.equal(await send("DELETE", path), 200);
  assert.equal((await req("mine/favorites")).data.length, 0);
  assert.equal(await send("DELETE", path), 200);

  const author = ['{"author":', '"Jun"}'];
  assert.equal(await send("DELETE", "favorite-authors", author), 200);
  assert.equal((await req("comics/1")).data.authorFavorited, false);
  const limit = 100 * 1024;
  assert.equal(await send("POST", path, ["{}", " ".repeat(limit - 2)]), 200);
  assert.equal(await send("DELETE", path, ["{}", " ".repeat(limit - 1)]), 413);
  assert.equal((await req("comics/1")).data.favorited, true);
});
