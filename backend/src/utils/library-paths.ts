import path from "node:path";

function syntax(value: string) {
  if (/^(?:[a-z]:[\\/]|\\\\[^\\])/i.test(value)) return path.win32;
  if (value.startsWith("/")) return path.posix;
  return null;
}

function validSuffix(value: string) {
  return value
    .split("/")
    .every(
      (part) =>
        part !== "" && part !== "." && part !== ".." && !/[\\:\0]/.test(part),
    );
}

// 用原路径的语法求相对位置，不能在 Linux 上按本机规则解析盘符。
function within(root: string, file: string) {
  const api = syntax(root);
  if (!api || api !== syntax(file) || file.split(/[\\/]/).includes(".."))
    return null;
  const suffix = api.relative(root, file).split(api.sep).join("/");
  return suffix === "" || validSuffix(suffix) ? suffix : null;
}

export class LibraryPaths {
  readonly root: string;
  readonly identity: string;
  readonly previous?: string;

  constructor(root: string, id?: string, previous?: string) {
    this.root = root ? path.resolve(root) : "";
    if (id !== undefined && !/^[a-zA-Z0-9_-]{1,64}$/.test(id))
      throw new Error(
        "COMIC_LIBRARY_ID 仅允许 1 到 64 位字母、数字、下划线和短横线",
      );
    this.identity = id ? "library:" + id : this.root;
    if (previous !== undefined) {
      const api = syntax(previous);
      if (
        !api ||
        api.parse(api.normalize(previous)).root === api.normalize(previous) ||
        previous.split(/[\\/]/).includes("..") ||
        previous.includes("\0")
      )
        throw new Error(
          "COMIC_LEGACY_ROOT 必须是旧书库的绝对目录，不能是磁盘根目录",
        );
      if (
        this.root &&
        (within(this.root, previous) !== null ||
          within(previous, this.root) !== null)
      )
        throw new Error("新旧漫画根目录不能相同或相互包含");
      this.previous = api.normalize(previous);
    }
  }

  isCurrent(root: string) {
    return this.identity === this.root
      ? within(this.root, root) === ""
      : root === this.identity;
  }

  owns(root: string) {
    return (
      root === this.identity ||
      within(this.root, root) === "" ||
      (!!this.previous && within(this.previous, root) === "")
    );
  }

  resolve(stored: string | null) {
    if (!stored || !this.root) return null;
    const prefix = this.identity + "/";
    const relative = stored.startsWith("library:")
      ? this.identity !== this.root && stored.startsWith(prefix)
        ? stored.slice(prefix.length)
        : null
      : (within(this.root, stored) ??
        (this.previous ? within(this.previous, stored) : null));
    if (!relative || !validSuffix(relative)) return null;
    return { relative, file: path.join(this.root, relative) };
  }

  // 与预览共用，在首批写入前发现不可表示或过长的路径。
  validateScan(comics: { chapters: { images: { path: string }[] }[] }[]) {
    if (this.identity === this.root) return;
    for (const comic of comics)
      for (const chapter of comic.chapters)
        for (const image of chapter.images) this.store(image.path);
  }

  // 扫描快照保留实际入口，只有入库副本改用书库标识和相对路径。
  store(file: string) {
    if (this.identity === this.root) return file;
    const relative = within(this.root, file);
    if (!relative) throw new Error("扫描图片路径无效或超出当前漫画库");
    const stored = this.identity + "/" + relative;
    if (Array.from(stored).length > 500)
      throw new Error("漫画图片路径超过数据库长度限制");
    return stored;
  }
}
