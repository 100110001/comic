import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { cleanupSource } from "../src/lib/browser-import.ts";

function fixture(t) {
  const removed = [];
  const markers = new Set();
  const files = [
    { name: "01.jpg", bytes: 3, sha: createHash("sha256").update("abc").digest("hex") },
  ];
  const chapters = ["新增", "相同", "冲突"].map((name) => ({ name, files, same: name === "相同" }));
  const disk = structuredClone(chapters);
  const content = new Map();
  const original = {
    getDirectoryHandle(name) {
      return {
        name,
        getFileHandle(file, options) {
          if (options?.create) {
            markers.add(name + "/" + file);
            return {};
          }
          assert.equal(file, "01.jpg");
          return { getFile: () => new File([content.get(name) ?? "abc"], file) };
        },
        removeEntry(file, options) {
          assert.equal(options, undefined);
          if (file.startsWith(".source-")) assert.ok(markers.delete(name + "/" + file));
          else removed.push(name + "/" + file);
        },
      };
    },
    removeEntry(name, options) {
      assert.equal(options, undefined);
      removed.push(name);
    },
  };
  const dir = {
    name: "样本",
    requestPermission: () => "granted",
    getDirectoryHandle: () => original,
  };
  const source = { book: { dir, chapters }, plan: { move: true, chapters: [chapters[0]] } };
  t.mock.method(globalThis, "fetch", async (_, init) => {
    const { marker } = JSON.parse(init.body);
    assert.ok(markers.has("新增/.source-" + marker));
    return Response.json({ code: 0, data: { disk } });
  });
  t.after(() => assert.equal(markers.size, 0));
  return { source, disk, content, removed };
}

test("复制任务拒绝清理，移动默认仅删除已选图片", async (t) => {
  const { source, removed } = fixture(t);
  source.plan.move = false;
  await assert.rejects(cleanupSource("", source, false, false), /复制任务/);
  source.plan.move = true;
  assert.equal(await cleanupSource("", source, false, false), 1);
  assert.deepEqual(removed, ["新增/01.jpg"]);
});

test("额外确认可清理相同章节和空目录，保留冲突章节", async (t) => {
  const { source, removed } = fixture(t);
  assert.equal(await cleanupSource("", source, true, true), 2);
  assert.deepEqual(removed, ["新增/01.jpg", "新增", "相同/01.jpg", "相同"]);
});

test("任意来源或目标已变化时，预检中止并移除探针", async (t) => {
  const { source, removed, disk, content } = fixture(t);
  content.set("相同", "xyz");
  await assert.rejects(cleanupSource("", source, true, true), /来源图片已变化/);
  content.clear();
  disk.splice(1, 1);
  await assert.rejects(cleanupSource("", source, true, true), /正式书库已变化/);
  assert.deepEqual(removed, []);
});
