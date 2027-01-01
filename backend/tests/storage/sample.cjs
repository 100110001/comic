const fs = require("node:fs");
const path = require("node:path");

// 创建 500 页样本，返回待追加的第 501 页路径。
function sample(root) {
  const dir = path.join(root, "Sample", "original", "Part");
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < 500; i++) {
    fs.writeFileSync(path.join(dir, String(i).padStart(4, "0") + ".jpg"), "");
  }
  return path.join(dir, "0500.jpg");
}

function smallBooks(root) {
  for (const name of ["无作者", "[Alice] 同名", "[Bob] 同名"]) {
    const dir = path.join(root, name, "original", "第一章");
    fs.mkdirSync(dir, { recursive: true });
    for (const page of ["001", "002", "003", "004"]) {
      fs.writeFileSync(path.join(dir, page + ".jpg"), "");
    }
  }
}

function isolate(dir) {
  const root = path.join(dir, "books");
  fs.mkdirSync(root);
  Object.assign(process.env, {
    COMIC_ROOT: root,
    COMIC_LIBRARY_ID: "fixture",
    COMIC_DB_READ_ONLY: "0",
    COMIC_DB_PATH: path.join(dir, "comic.db"),
    COMIC_MAINTENANCE_LOCK_DIR: dir,
    COMIC_LOG_DIR: dir,
  });
  delete process.env.COMIC_LEGACY_ROOT;
  return root;
}

function library(t) {
  const dir = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "comic-library-"),
  );
  const root = isolate(dir);
  const storage = require("../../dist/db/storage");
  storage.initializeStorage();
  const { config } = require("../../dist/config");
  config.library = new (require("../../dist/utils/library-paths").LibraryPaths)(
    root,
    "fixture",
  );
  config.comicRoot = root;
  const { app } = require("../../dist/app");
  t.after(() => {
    storage.closeStorage();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  return { root, app, sqlite: storage.getStorage().sqlite };
}
module.exports = { sample, smallBooks, isolate, library };
