const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { renamePlan, renameCandidates } = require("../dist/services/maintenance/rename-comic");
const { LibraryPaths } = require("../dist/utils/library-paths");
const { organizeComic } = require("../dist/services/maintenance/organize");
const { scanComics } = require("../dist/services/maintenance/scan");
const { resolveComicDirectory } = require("../dist/services/comic-directory");

function fixture(t) {
  const prefix = path.join(os.tmpdir(), "comic-maintenance-");
  const root = fs.mkdtempSync(prefix);
  t.after(() => {
    assert.ok(path.resolve(root).startsWith(path.resolve(prefix)));
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

test("标准结构保留 original，识别作者、多个章节与图片顺序", (t) => {
  const root = fixture(t);
  const book = path.join(root, "[作者] 漫画");
  for (const name of ["第10話", "第2話", "番外編", "目录.jpg"]) {
    const chapter = path.join(book, "original", name);
    fs.mkdirSync(chapter, { recursive: true });
    for (const file of ["002.PNG", "001.jpg", "说明.txt"])
      fs.writeFileSync(path.join(chapter, file), "image");
  }
  assert.equal(organizeComic(book, false, () => assert.fail("不应改动标准结构")), 0);
  const [comic] = scanComics(root);
  assert.equal(comic.title, "漫画");
  assert.equal(comic.author, "作者");
  assert.deepEqual(comic.chapters.map(c => c.name), ["第2話", "第10話", "番外編", "目录.jpg"]);
  for (const chapter of comic.chapters) {
    assert.equal(chapter.path, path.join(book, "original", chapter.name));
    assert.deepEqual(chapter.images.map(i => i.filename), ["001.jpg", "002.PNG"]);
    assert.equal(chapter.images[0].path, path.join(chapter.path, "001.jpg"));
    assert.equal(chapter.images[0].width, null);
  }
});

test("不接受旧层级、混合目录、散图、额外嵌套或错误的 original 名称", (t) => {
  for (const location of [[], ["旧章"], ["original"], ["original", "章", "套层"], ["Original", "章"]]) {
    const root = fixture(t);
    const dir = path.join(root, "异常", ...location);
    fs.mkdirSync(dir, {recursive:true});
    fs.writeFileSync(path.join(dir, "1.jpg"), "image");
    assert.throws(() => scanComics(root), /original/);
  }
});

test("显式整理迁入 original，保留章节、默认章与说明文件，重复执行无变化", (t) => {
  const root = fixture(t);
  const book = path.join(root, "漫画");
  fs.mkdirSync(path.join(book, "第1話"), {recursive:true});
  fs.writeFileSync(path.join(book, "第1話", "02.png"), "chapter");
  fs.writeFileSync(path.join(book, "001.jpg"), "image");
  fs.writeFileSync(path.join(book, "说明.txt"), "note");
  const plan = [];
  assert.equal(organizeComic(book, true, e => plan.push(e)), 0);
  assert.equal(plan.length, 2);
  assert(!fs.existsSync(path.join(book, "original")));
  const actual = [];
  assert.equal(organizeComic(book, false, e => actual.push(e)), 0);
  assert.deepEqual(actual, plan);
  assert.equal(fs.readFileSync(path.join(book, "original", "默认", "001.jpg"), "utf8"), "image");
  assert.equal(fs.readFileSync(path.join(book, "original", "第1話", "02.png"), "utf8"), "chapter");
  assert.equal(fs.readFileSync(path.join(book, "说明.txt"), "utf8"), "note");
  assert.equal(organizeComic(book, false, () => assert.fail()), 0);
  assert.equal(scanComics(root)[0].chapters.length, 2);
});

test("混合目录冲突不移动任何内容", (t) => {
  const book=fixture(t);
  fs.mkdirSync(path.join(book, "original", "卷"), {recursive:true});
  fs.writeFileSync(path.join(book, "original", "卷", "001.jpg"), "target");
  fs.mkdirSync(path.join(book, "卷"));
  fs.writeFileSync(path.join(book, "卷", "001.jpg"), "source");
  assert.equal(organizeComic(book, false), 1);
  assert.equal(fs.readFileSync(path.join(book, "卷", "001.jpg"), "utf8"), "source");
  assert.equal(fs.readFileSync(path.join(book, "original", "卷", "001.jpg"), "utf8"), "target");
});

test("明确指定漫画目录不依赖 COMIC_ROOT，拒绝混用目标和未知参数", (t) => {
  const root = fixture(t);
  const lockRoot = fixture(t);
  fs.writeFileSync(path.join(root, "001.jpg"), "image");
  const run = (args) => spawnSync(process.execPath, [path.join(__dirname, "../dist/scripts/organize.js"), ...args], {
    env: { ...process.env, COMIC_ROOT: path.join(root, "missing"), COMIC_MAINTENANCE_LOCK_DIR: lockRoot, COMIC_LOG_DIR: path.join(lockRoot, "logs") },
    cwd: lockRoot, stdio: "ignore", timeout: 20000,
  });
  assert.equal(run(["--comic", root, "--dry-run"]).status, 0);
  assert.equal(run(["--comic", root, "--root", root]).status, 1);
  assert.equal(run(["--comic", root, "--dryrun"]).status, 1);
  assert.deepEqual(fs.readdirSync(root), ["001.jpg"]);
});

test("链接漫画库保留配置路径，图片相对路径与打开目录校验兼容", async (t) => {
  const root = fixture(t);
  const actual = path.join(root, "actual");
  const alias = path.join(root, "alias");
  fs.mkdirSync(path.join(actual, "book", "original", "章"), { recursive: true });
  fs.writeFileSync(path.join(actual, "book", "original", "章", "001.jpg"), "image");
  fs.symlinkSync(actual, alias, process.platform === "win32" ? "junction" : "dir");
  try {
    const comic = scanComics(alias)[0];
    const chapter = comic.chapters[0];
    const image = chapter.images[0];
    assert.equal(comic.path, path.join(alias, "book"));
    assert.equal(chapter.path, path.join(alias, "book", "original", "章"));
    assert.equal(image.path, path.join(alias, "book", "original", "章", "001.jpg"));
    assert.equal(path.relative(alias, image.path), path.join("book", "original", "章", "001.jpg"));
    assert.equal(fs.readFileSync(image.path, "utf8"), "image");
    const resolved = await resolveComicDirectory(alias, image.path);
    // Windows runner 的 TEMP 可能使用 8.3 短路径；两边均用原生解析比较实际目录。
    assert.equal(
      fs.realpathSync.native(resolved),
      fs.realpathSync.native(path.join(actual, "book")),
    );
  } finally {
    fs.unlinkSync(alias);
  }
});

test("拒绝章内链接，整理不移动链接目标", (t) => {
  const root = fixture(t);
  const book = path.join(root, "漫画");
  const original = path.join(book, "original");
  fs.mkdirSync(original, {recursive:true});
  const actual = fixture(t);
  fs.writeFileSync(path.join(actual, "1.jpg"), "image");
  const link = path.join(original, "章");
  fs.symlinkSync(actual, link, process.platform === "win32" ? "junction" : "dir");
  try {
    assert.throws(() => scanComics(root), /链接/);
    assert.throws(() => organizeComic(book, false), /链接/);
  } finally {
    fs.unlinkSync(link);
  }
});

test("空 original 和 original 下的散图必须先人工归章，整理不猜测章节", (t) => {
  const root = fixture(t);
  const book = path.join(root, "漫画");
  const dir = path.join(book, "original");
  fs.mkdirSync(dir, { recursive: true });
  assert.throws(() => scanComics(root), /缺少章节/);
  const file = path.join(dir, "001.jpg");
  fs.writeFileSync(file, "sample");
  assert.throws(() => organizeComic(book, false), /章节目录/);
  assert.equal(fs.readFileSync(file, "utf8"), "sample");
});

test("只允许唯一且完整的单本改名，目标变化需重新预览", (t) => {
  const root = fixture(t);
  const lib = new LibraryPaths(root, "test"),
    folder = "[新作者] 新书";
  const dir = path.join(root, folder, "original", "章");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "01.jpg");
  fs.writeFileSync(file, "old");
  const book = {
    id: 42,
    title: "旧书",
    author: null,
    source_root: lib.identity,
    cover_path: "library:test/旧书/original/章/01.jpg",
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
  const sibling = path.join(root, "同名文件不同书", "original", "章");
  fs.mkdirSync(sibling, { recursive: true });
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
  assert.equal(first.newCover, "library:test/" + folder + "/original/章/01.jpg");
  assert.throws(() => renamePlan(lib, book, pages, folder, true), /目标已入库/);
  assert.throws(() => renamePlan(lib, book, pages, "../escape", false));
  fs.writeFileSync(file, "different");
  assert.notEqual(plan().confirmation, first.confirmation);
  fs.writeFileSync(path.join(dir, "02.jpg"), "");
  assert.throws(plan, /额外图片/);
});

test("维护入口拒绝外部命令、绝对路径和调用方提供的同步校验码", () => {
  const { maintenanceInput, workerMaintenanceInput } = require("../dist/contracts/maintenance-input");
  for (const schema of [maintenanceInput, workerMaintenanceInput]) {
    for (const extra of [{ command: "node" }, { path: path.resolve("books") }, { args: [] }])
      assert.equal(schema.safeParse({ operation: "library-health", ...extra }).success, false);
    assert.equal(schema.safeParse({ operation: "exec" }).success, false);
  }
  const sync = { operation: "sync", confirmation: "a".repeat(64) };
  assert.equal(maintenanceInput.safeParse(sync).success, false);
  assert.equal(workerMaintenanceInput.safeParse(sync).success, true);
});

test("整理报告区分标准目录、迁移和冲突，重复预览零写入",async t=>{
 const root=fixture(t);
 const {previewOrganize}=require("../dist/services/organize-preview");
 for(const name of ["标准/original/01","迁入/01","混合/original/01","混合/02","散图"]) {
  fs.mkdirSync(path.join(root,name),{recursive:true});
  fs.writeFileSync(path.join(root,name,"01.jpg"),"abc");
 }
 const before=fs.readdirSync(root,{recursive:true});
 const rows=[];
 const result=await previewOrganize(r=>rows.push(r),root);
 assert.equal(result.issues,1);
 assert.deepEqual(rows.map(r=>r.kind).sort(),["章节迁入","无需整理","散图归章","冲突"].sort());
 assert.ok(rows.some(r=>r.after==="迁入/original/01/"&&r.advice.includes("3 字节")));
 assert.equal(JSON.stringify(rows).includes(root),false);
 assert.deepEqual(await previewOrganize(undefined,root),result);
 assert.deepEqual(fs.readdirSync(root,{recursive:true}),before);
});
