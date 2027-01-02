import type { DiskChapter, UploadPlan, WorkCommand, WorkspaceData, TransferJob } from "../../types";
import { apiFetch } from "./api-fetch.ts";

export type Page = DiskChapter["files"][number];
export type LocalChapter = {
  name: string;
  files: Page[];
  handles: FileSystemFileHandle[];
  old?: DiskChapter;
  same: boolean;
  selected: boolean;
};
export type LocalBook = {
  dir: FileSystemDirectoryHandle;
  chapters: LocalChapter[];
  error?: string;
};
export type Attached = { book: LocalBook; plan: UploadPlan; handles: FileSystemFileHandle[] };
const api = "/api/admin/maintenance/";
export class CredentialError extends Error {}
async function post<T>(
  token: string,
  endpoint: string,
  body: File | string,
  signal?: AbortSignal,
): Promise<T> {
  const res = await apiFetch(api + endpoint, {
    method: "POST",
    cache: "no-store",
    signal: signal ?? AbortSignal.timeout(120000),
    headers: {
      "content-type": typeof body === "string" ? "application/json" : "application/octet-stream",
      "X-Comic-Workbench": "1",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body,
  });
  if (res.status === 401) throw new CredentialError("请输入有效的维护凭据");
  if (res.status === 404) throw Error("请先更新并重启后端，再打开导入工作台");
  const data = await res.json();
  if (!res.ok || data.code !== 0) throw Error(data.message || "操作失败");
  return data.data;
}
export const request = (token: string, cmd: WorkCommand, signal?: AbortSignal) =>
  post<WorkspaceData>(token, "workspace", JSON.stringify(cmd), signal);
export const upload = (token: string, id: string, index: number, file: File) =>
  post<TransferJob>(token, "uploads/" + id + "/" + index, file);
export const bytes = (v: number) =>
  v >= 1e9
    ? (v / 1e9).toFixed(2) + " GB"
    : v >= 1e6
      ? (v / 1e6).toFixed(1) + " MB"
      : v >= 1000
        ? (v / 1000).toFixed(1) + " KB"
        : v + " B";
export const problem = (e: unknown) => (e instanceof Error ? e.message : "操作未完成");
export function pick() {
  const host = window as Window & {
    showDirectoryPicker?: (options: { mode: string }) => Promise<FileSystemDirectoryHandle>;
  };
  if (!host.showDirectoryPicker)
    throw Error("请使用 Chrome 或 Edge，通过 localhost 或 HTTPS 打开后台");
  return host.showDirectoryPicker({ mode: "read" });
}
async function entries(dir: FileSystemDirectoryHandle) {
  const folders: FileSystemDirectoryHandle[] = [],
    images: FileSystemFileHandle[] = [];
  for await (const entry of (
    dir as FileSystemDirectoryHandle & {
      values: () => AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>;
    }
  ).values()) {
    if (entry.kind === "directory") folders.push(entry);
    else if (/\.(jpg|jpeg|png|webp|gif|avif)$/i.test(entry.name)) images.push(entry);
    else if (/\.(part|download|crdownload|partial|tmp)$/i.test(entry.name))
      throw Error("存在未完成的下载");
  }
  return {
    folders: folders.sort((a, b) => a.name.localeCompare(b.name, "zh-CN", { numeric: true })),
    images: images.sort((a, b) => (a.name < b.name ? -1 : 1)),
  };
}
async function describe(handle: FileSystemFileHandle): Promise<Page> {
  const file = await handle.getFile();
  if (!file.size || file.size > 64 * 1024 * 1024)
    throw Error(file.name + " 为空或超过 64 MB 单图限制");
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return {
    name: file.name,
    bytes: file.size,
    sha: Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join(""),
  };
}
const equal = (a: Page[], b?: Page[]) =>
  !!b && a.length === b.length && a.every((f, i) => f.name === b[i].name && f.sha === b[i].sha);
export async function scan(
  dir: FileSystemDirectoryHandle,
  token: string,
  report: (s: string) => void,
): Promise<LocalBook> {
  const { folders, images } = await entries(dir);
  if (folders.length !== 1 || folders[0].name !== "original" || images.length)
    throw Error("需要「漫画 / original / 章节 / 图片」");
  const folder = await entries(folders[0]);
  if (!folder.folders.length || folder.images.length) throw Error("original 下需要章节目录");
  const chapters: LocalChapter[] = [];
  for (const ch of folder.folders) {
    const { images: handles, folders: sub } = await entries(ch);
    if (!handles.length || sub.length) throw Error(ch.name + " 为空或有多余目录");
    const files: Page[] = [];
    for (const h of handles) {
      if (files.length % 10 === 0)
        report(
          dir.name + " · " + ch.name + " · " + (files.length + 1) + " / " + handles.length + " 张",
        );
      files.push(await describe(h));
    }
    chapters.push({ name: ch.name, files, handles, selected: false, same: false });
  }
  report(dir.name + " · 正在核对书库");
  const disk = (await request(token, { action: "inspect", name: dir.name })).disk ?? [];
  for (const ch of chapters) {
    ch.old = disk.find((v) => v.name === ch.name);
    ch.same = equal(ch.files, ch.old?.files);
    ch.selected = !ch.old;
  }
  return { dir, chapters };
}
export async function scanFolder(
  token: string,
  report: (s: string) => void,
  add: (b: LocalBook) => void,
) {
  const root = await pick();
  const { folders } = await entries(root);
  const books = folders.some((f) => f.name === "original") ? [root] : folders;
  if (!books.length) throw Error("没有找到标准漫画目录");
  for (const [i, dir] of books.entries()) {
    try {
      add(
        await scan(dir, token, (s) =>
          report("扫描 " + (i + 1) + " / " + books.length + " 本 · " + s),
        ),
      );
    } catch (e) {
      if (e instanceof CredentialError) throw e;
      add({ dir, chapters: [], error: problem(e) });
    }
  }
}
export function makePlan(book: LocalBook, move: boolean): UploadPlan {
  return {
    name: book.dir.name,
    move,
    chapters: book.chapters
      .filter((c) => c.selected && !c.same)
      .map((c) => ({ name: c.name, files: c.files, replace: c.old?.stamp ?? null })),
  };
}
export function attach(book: LocalBook, plan: UploadPlan): Attached {
  if (book.dir.name !== plan.name) throw Error("请选择任务对应的单本漫画目录");
  const handles = plan.chapters.flatMap((c) => {
    const source = book.chapters.find((ch) => ch.name === c.name);
    if (!source || !equal(c.files, source.files)) throw Error("来源文件已变化，请重新扫描并确认");
    return source.handles;
  });
  return { book, plan, handles };
}
export function bookPath(name: string, chapter: string, file: string) {
  return "/static/" + [name, "original", chapter, file].map(encodeURIComponent).join("/");
}
export async function cleanupSource(
  token: string,
  source: Attached,
  duplicates: boolean,
  empty: boolean,
) {
  const { book, plan } = source,
    dir = book.dir;
  if (!plan.move) throw Error("复制任务禁止清理");
  const permission = await (
    dir as FileSystemDirectoryHandle & {
      requestPermission: (o: { mode: string }) => Promise<string>;
    }
  ).requestPermission({ mode: "readwrite" });
  if (permission !== "granted") throw Error("未取得目录写入授权");
  // 浏览器不提供绝对路径。随机探针在正式目录可见时必须拒绝清理。
  const marker = crypto.randomUUID(),
    key = ".source-" + marker;
  const original = await dir.getDirectoryHandle("original");
  const folders: FileSystemDirectoryHandle[] = [];
  const eligible = book.chapters.filter(
    (ch) => plan.chapters.some((c) => c.name === ch.name) || (duplicates && ch.same),
  );
  let disk: DiskChapter[];
  try {
    for (const ch of eligible) {
      const folder = await original.getDirectoryHandle(ch.name);
      await folder.getFileHandle(key, { create: true });
      folders.push(folder);
    }
    const response = await request(token, { action: "inspect", name: dir.name, marker });
    disk = response.disk ?? [];
  } finally {
    await Promise.all(folders.map((folder) => folder.removeEntry(key)));
  }
  const ready: { dir: FileSystemDirectoryHandle; files: Page[] }[] = [];
  for (const ch of book.chapters) {
    const selected = plan.chapters.find((c) => c.name === ch.name);
    if (!selected && !(duplicates && ch.same)) continue;
    const files = selected?.files ?? ch.files;
    const current = disk.find((c) => c.name === ch.name);
    if (!equal(files, current?.files)) throw Error("正式书库已变化，停止清理");
    const folder = await original.getDirectoryHandle(ch.name);
    for (const f of files)
      if ((await describe(await folder.getFileHandle(f.name))).sha !== f.sha)
        throw Error("来源图片已变化，停止清理");
    ready.push({ dir: folder, files });
  }
  let count = 0;
  for (const group of ready) {
    for (const f of group.files) {
      if ((await describe(await group.dir.getFileHandle(f.name))).sha !== f.sha)
        throw Error("来源图片已变化，停止清理");
      await group.dir.removeEntry(f.name);
      count++;
    }
    if (empty) {
      try {
        await original.removeEntry(group.dir.name);
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "InvalidModificationError")) throw e;
      }
    }
  }
  return count;
}
