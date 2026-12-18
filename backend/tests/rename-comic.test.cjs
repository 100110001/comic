const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const {
  renamePlan,
  renameCandidates,
} = require("../dist/scripts/rename-comic");
const { LibraryPaths } = require("../dist/utils/library-paths");
test("只允许唯一且完整的单本改名，目标变化需重新预览", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "comic-rename-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const lib = new LibraryPaths(root, "test"),
    folder = "[新作者] 新书";
  const dir = path.join(root, folder);
  fs.mkdirSync(dir);
  const file = path.join(dir, "01.jpg");
  fs.writeFileSync(file, "old");
  const book = {
    id: 42,
    title: "旧书",
    author: null,
    source_root: lib.identity,
    cover_path: "library:test/旧书/01.jpg",
  };
  const pages = [{ id: 3, path: book.cover_path }];
  const plan = () => renamePlan(lib, book, pages, folder, false);
  const first = plan();
  assert.notEqual(
    renamePlan(lib, { ...book, deleted_at: new Date() }, pages, folder, false)
      .confirmation,
    first.confirmation,
  );
  assert.throws(() => renamePlan(lib, book, pages, "旧书", false), /仅换盘/);
  const sibling = path.join(root, "同名文件不同书");
  fs.mkdirSync(sibling);
  fs.writeFileSync(path.join(sibling, "01.jpg"), "different");
  const choices = renameCandidates(lib, book, pages, new Set());
  assert.equal(choices.ambiguous, true);
  assert.deepEqual(
    new Set(choices.candidates),
    new Set([folder, "同名文件不同书"]),
  );
  assert.deepEqual(
    renameCandidates(lib, book, pages, new Set(["同名文件不同书"])).candidates,
    [folder],
  );
  assert.equal(first.updates[0].id, 3);
  assert.equal(first.next.author, "新作者");
  assert.equal(first.newCover, "library:test/" + folder + "/01.jpg");
  assert.throws(() => renamePlan(lib, book, pages, folder, true), /目标已入库/);
  assert.throws(() => renamePlan(lib, book, pages, "../escape", false));
  fs.writeFileSync(file, "different");
  assert.notEqual(plan().confirmation, first.confirmation);
  fs.writeFileSync(path.join(dir, "02.jpg"), "");
  assert.throws(plan, /额外图片/);
});
