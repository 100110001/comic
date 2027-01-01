const assert = require("node:assert/strict");
const { parentPort, workerData } = require("node:worker_threads");
const { setTimeout: sleep } = require("node:timers/promises");
const { performance } = require("node:perf_hooks");
const { getStorage, closeStorage } = require("../../dist/db/storage");
const {
  getComics,
  updateComicProgress,
} = require("../../dist/services/comics");
const { getChapterImages } = require("../../dist/services/chapters");

// 独立连接走正式服务，跳过 HTTP、响应缓存和原图探测。
async function readDuringSync({ book, running }) {
  const options = {
    pageOffset: 1,
    pageSize: 20,
    keyword: "",
    random: false,
    recent: false,
  };
  getStorage();
  const samples = { list: [], chapter: [], progress: [], lag: [], rss: 0 };
  try {
    parentPort.postMessage("ready");
    Atomics.wait(running, 0, 0);
    let revision = 0;
    while (Atomics.load(running, 0) === 1) {
      const start = performance.now();
      const tick = sleep(1).then(() =>
        Math.max(0, performance.now() - start - 1),
      );
      const { rows } = await getComics(options);
      const mid = performance.now();
      const images = await getChapterImages(book.chapter);
      const writing = performance.now();
      const result = await updateComicProgress(
        book.id,
        book.chapter,
        0,
        revision,
        images[0].id,
      );
      const end = performance.now();
      assert.equal(rows.length, 4);
      assert.equal(images.length, 501);
      assert.ok(images[0].path.endsWith(images[0].filename));
      assert.equal(result.revision, ++revision);
      samples.list.push(mid - start);
      samples.chapter.push(writing - mid);
      samples.progress.push(end - writing);
      samples.rss = Math.max(samples.rss, process.memoryUsage.rss());
      samples.lag.push(await tick);
    }
  } finally {
    closeStorage();
  }
  parentPort.postMessage(samples);
}
readDuringSync(workerData);
