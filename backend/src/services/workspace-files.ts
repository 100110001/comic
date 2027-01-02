import fs from "node:fs";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { imageSize } from "image-size";
import { config } from "../config.ts";
import { databasePath, assertPrivateFile } from "../db/storage.ts";
import { readChapters, readEntries } from "../utils/comic-layout.ts";
import {
  check,
  checkName,
  directory,
  digest,
  ImportIssue,
} from "./import-source.ts";
import { bookKey, checksum } from "./import-plan.ts";
import {
  planSchema,
  type UploadPlan,
  type ChapterBackup,
  type DiskChapter,
} from "../contracts/workbench.ts";

export function store() {
  const root = databasePath() + ".imports";
  assertPrivateFile(root);
  fs.mkdirSync(root, { recursive: true });
  directory(root);
  return root;
}
export function space(id: string) {
  check(/^[a-f0-9-]{36}$/.test(id), "记录编号无效");
  const dir = path.join(store(), id);
  directory(dir);
  return dir;
}
export function createSpace(id: string) {
  fs.mkdirSync(path.join(store(), id));
  return space(id);
}
export function atomic(file: string, data: object) {
  const tmp = file + "." + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(data), { flag: "wx", flush: true });
  fs.renameSync(tmp, file);
}
export function readPlan(id: string) {
  const plan = planSchema.parse(
    JSON.parse(fs.readFileSync(path.join(space(id), "plan.json"), "utf8")),
  );
  validate(plan);
  return plan;
}
export function validate(plan: UploadPlan) {
  checkName(plan.name);
  check(
    ![plan.name, ...plan.chapters.map((c) => c.name)].some((n) =>
      n.includes("\0"),
    ),
    "名称包含非法字符",
  );
  check(plan.name.toLowerCase() !== "original", "请直接选择漫画目录");
  const unique = (names: string[]) => {
    for (const n of names) checkName(n);
    check(
      new Set(names.map((n) => n.toLowerCase())).size === names.length,
      "名称重复或存在大小写冲突",
    );
  };
  unique(plan.chapters.map((c) => c.name));
  for (const ch of plan.chapters) {
    unique(ch.files.map((f) => f.name));
    for (const f of ch.files)
      check(/\.(jpe?g|png|gif|webp|avif)$/i.test(f.name), "不支持的图片格式");
  }
}
export function destination(name: string) {
  checkName(name);
  const root = config.library.root;
  if (!root || !fs.statSync(root).isDirectory()) throw Error("书库不可用");
  const dir = path.join(root, name);
  const match = readEntries(root).filter(
    (e) =>
      e.isDirectory() &&
      !e.name.startsWith(".") &&
      (e.name.toLowerCase() === name.toLowerCase() ||
        bookKey(e.name) === bookKey(name)),
  );
  check(
    match.length <= 1 && (!match.length || match[0]!.name === name),
    "书库已有同名目录，请先核对改名关联",
  );
  if (fs.existsSync(dir)) directory(dir);
  return dir;
}
type Page = DiskChapter["files"][number];
export function stamp(files: Page[]) {
  return digest(
    [...files]
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map((f) => [f.name, f.bytes, f.sha]),
  );
}
export async function inspect(name: string, marker?: string) {
  const dir = destination(name);
  if (!fs.existsSync(dir)) return [];
  if (marker)
    check(
      !fs.existsSync(path.join(dir, ".source-" + marker)),
      "来源就是正式书库，禁止清理",
    );
  const list: DiskChapter[] = [];
  for (const ch of readChapters(dir)) {
    if (marker)
      check(
        !fs.existsSync(path.join(ch.path, ".source-" + marker)),
        "来源章节属于正式书库，禁止清理",
      );
    const files: Page[] = [];
    for (const filename of ch.files.sort()) {
      const file = path.join(ch.path, filename);
      const h = createHash("sha256");
      for await (const part of fs.createReadStream(file)) h.update(part);
      files.push({
        name: filename,
        bytes: fs.statSync(file).size,
        sha: h.digest("hex"),
      });
    }
    list.push({ name: ch.name, stamp: stamp(files), files });
  }
  return list;
}
export function validateImage(data: Buffer, expected: Page) {
  check(
    data.length === expected.bytes &&
      createHash("sha256").update(data).digest("hex") === expected.sha,
    "图片内容变化，请重新扫描",
  );
  try {
    const { type, width, height } = imageSize(data);
    const ext = path
      .extname(expected.name)
      .slice(1)
      .toLowerCase()
      .replace("jpeg", "jpg");
    check(
      width && height && (type === ext || (ext === "avif" && type === "heif")),
      "图片格式与扩展名不一致",
    );
  } catch {
    throw new ImportIssue("图片无法识别或扩展名不匹配");
  }
}
export function backupInfo(id: string): ChapterBackup {
  const data = JSON.parse(
    fs.readFileSync(path.join(space(id), "backup.json"), "utf8"),
  ) as ChapterBackup;
  check(data.id === id, "备份信息异常");
  return data;
}
export function backupList() {
  return readEntries(store())
    .filter(
      (e) =>
        e.isDirectory() &&
        /^[a-f0-9-]{36}$/.test(e.name) &&
        fs.existsSync(path.join(space(e.name), "backup.json")),
    )
    .map((e) => backupInfo(e.name))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export function saveBackup(name: string, ch: DiskChapter, source: string) {
  const id = randomUUID(),
    dir = createSpace(id);
  const plan = {
    name,
    move: false,
    chapters: [{ name: ch.name, files: ch.files, replace: null }],
  };
  check(planSchema.safeParse(plan).success, "旧章超出备份恢复限制，请先核对");
  validate(plan);
  check(
    ch.files.length > 0 && readEntries(source).length === ch.files.length,
    "旧章为空或含其他文件，请先核对",
  );
  let bytes = 0;
  for (const [i, f] of ch.files.entries()) {
    const file = path.join(dir, String(i));
    fs.copyFileSync(
      path.join(source, f.name),
      file,
      fs.constants.COPYFILE_EXCL,
    );
    check(checksum(file) === f.sha, "备份校验失败");
    bytes += f.bytes;
  }
  atomic(path.join(dir, "plan.json"), plan);
  atomic(path.join(dir, "backup.json"), {
    id,
    name,
    chapter: ch.name,
    createdAt: new Date().toISOString(),
    count: ch.files.length,
    bytes,
  });
}
