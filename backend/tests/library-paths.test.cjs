const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { LibraryPaths } = require("../dist/utils/library-paths");
const { planComicPresence } = require("../dist/utils/import-presence");
const root = path.resolve("new-books");

test("显式旧根跨平台映射，重名目录和其他书库不会自动匹配", () => {
  const library = new LibraryPaths(root, "home", "D:\\Books");
  const target = { relative: "书 #1/1.jpg", file: path.join(root, "书 #1", "1.jpg") };
  assert.deepEqual(library.resolve("d:\\BOOKS\\书 #1\\1.jpg"), target);
  assert.deepEqual(library.resolve("library:home/书 #1/1.jpg"), target);
  assert.deepEqual(new LibraryPaths(root, "home", "/mnt/old").resolve("/mnt/old/书 #1/1.jpg"), target);
  assert.equal(library.store(target.file), "library:home/书 #1/1.jpg");
  for (const value of ["D:\\Books2\\1.jpg", "E:\\Books\\1.jpg", "library:other/1.jpg",
    "library:home/../x", "library:home//file", "library:home/D:/x", "library:home/..\\x",
    "D:\\Books\\..\\x", "D:\\Books", "1.jpg", null]) {
    assert.equal(library.resolve(value), null);
  }
  assert.throws(() => new LibraryPaths(root, "../x"));
  assert.throws(() => new LibraryPaths(root, "home", "D:\\"));
  assert.throws(() => new LibraryPaths(root, "home", path.join(root, "sub")));
  assert.throws(() => library.store(path.resolve("outside", "1.jpg")));
});

test("缺失检查只认当前标识、当前入口和指定旧根，旧封面仍参与保护", () => {
  const library = new LibraryPaths(root, "home", "D:\\Books");
  const rows = ["library:home", "library:other", "D:\\Books", root, null, null].map(
    (source_root, id) => ({ id, source_root, cover_path: id === 4 ? "D:\\Books\\old\\1.jpg" : null })
  );
  const plan = planComicPresence(rows, new Set(), library);
  assert.deepEqual(plan.missing.map(r => r.id), [0, 2, 3, 4]);
  assert.deepEqual(plan.unknownRoot.map(r => r.id), [5]);
  assert.equal(plan.visibleCount, 4);
});

test("新旧客户端共用封面，兼容值不暴露实际磁盘路径，URL 只编码一次", () => {
  process.env.COMIC_ROOT = root;
  process.env.COMIC_LIBRARY_ID = "home";
  delete process.env.COMIC_LEGACY_ROOT;
  const { comicResponse, recentComicResponse } = require("../dist/utils/catalog-response");
  const row = { id: 1, title: "书", chapter_count: 1, image_count: 1, favorited: 0,
    chapter_id: 2, page_number: 1, revision: 4, image_id: 5, chapter_title: "一", cover_path: "library:home/Book #1/100%.jpg" };
  for (const convert of [comicResponse, recentComicResponse]) {
    const data = convert(row);
    if(convert===recentComicResponse){assert.equal(data.imageId,5);assert.equal(data.revision,4);}
    assert.equal(data.coverUrl, "/static/Book%20%231/100%25.jpg");
    assert.equal(data.coverPath, "/comic/Book #1/100%.jpg");
    assert.equal(data.cover_path, data.coverPath);
    assert.equal(convert({...row, cover_path: null}).coverUrl, null);
  }
});
