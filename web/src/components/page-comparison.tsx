import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  bookPath,
  bytes,
  request,
  type LocalChapter,
  type Page,
  problem,
} from "@/lib/browser-import";
import { useQueue } from "./transfer";
import type { DiskChapter } from "../../types";

export function Thumbnail({ handle }: { handle?: FileSystemFileHandle }) {
  const [src, set] = useState("");
  useEffect(() => {
    let disposed = false,
      url = "";
    if (handle)
      void handle
        .getFile()
        .then((f) => {
          if (!disposed) {
            url = URL.createObjectURL(f);
            set(url);
          }
        })
        .catch(() => {});
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [handle]);
  return src ? (
    <img className="h-full w-full rounded object-cover" src={src} alt="" onError={() => set("")} />
  ) : (
    <span className="block h-full rounded bg-secondary" />
  );
}
type Compare = {
  name: string;
  chapter: string;
  old?: DiskChapter;
  files: Page[];
  handles?: FileSystemFileHandle[];
  backup?: string;
  start?: number;
};
export function Comparison({ data, close }: { data: Compare; close: () => void }) {
  const { name, chapter, old, files, handles, backup } = data;
  const { token } = useQueue();
  const [index, go] = useState(data.start ?? 0);
  const [zoom, scale] = useState(100);
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const [sizes, setSizes] = useState<string[]>([]);
  const count = Math.max(files.length, old?.files.length ?? 0);
  const page = files[index],
    stored = old?.files[index];
  useEffect(() => {
    let disposed = false,
      url = "";
    const abort = new AbortController();
    async function load() {
      if (!page) return;
      const result = backup
        ? (await request(token, { action: "backup", id: backup, index }, abort.signal)).image
        : await handles?.[index]?.getFile();
      if (disposed || !result) return;
      setSrc(typeof result === "string" ? result : (url = URL.createObjectURL(result)));
    }
    void load().catch((e) => {
      if (!disposed) setError(problem(e));
    });
    return () => {
      disposed = true;
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [index, handles, backup, token, page]);
  function move(i: number) {
    setSrc("");
    setSizes([]);
    setError("");
    go(i);
  }
  function side(label: string, item: Page | undefined, uri: string, i: number) {
    return (
      <div className="min-w-0 space-y-2">
        <strong className="break-all">
          {label} · {item?.name ?? "缺少对应图片"}
        </strong>
        {item && (
          <p className="muted">
            {bytes(item.bytes)} · {sizes[i] ?? "读取中"}
          </p>
        )}
        {item && uri && (
          <img
            className="mx-auto w-full object-contain"
            style={{ maxHeight: zoom * 0.56 + "dvh" }}
            src={uri}
            alt={label}
            onError={() => setError("图片加载失败")}
            onLoad={(e) => {
              const img = e.currentTarget;
              const size = img.naturalWidth + " × " + img.naturalHeight;
              setSizes((v) => {
                const next = [...v];
                next[i] = size;
                return next;
              });
            }}
          />
        )}
      </div>
    );
  }
  return (
    <Dialog open onOpenChange={close}>
      <DialogContent className="max-h-[96dvh] overflow-y-auto sm:max-w-[94vw]">
        <DialogTitle className="break-all pr-5">
          {name} · {chapter}
        </DialogTitle>
        <DialogDescription>
          第 {index + 1} / {count} 张 ·{" "}
          {page && stored ? (page.sha === stored.sha ? "内容相同" : "内容不同") : "按页码查看"}
        </DialogDescription>
        {error && <p role="alert">{error}</p>}
        <div className="max-h-[60dvh] overflow-auto">
          <div className={old ? "grid grid-cols-2 gap-3" : ""} style={{ width: zoom + "%" }}>
            {side(backup ? "备份" : "来源", page, src, 0)}
            {old &&
              side(
                "书库",
                stored,
                stored ? bookPath(name, chapter, stored.name) + "?v=" + stored.sha : "",
                1,
              )}
          </div>
        </div>
        <div className="tool-row">
          <Button disabled={!index} variant="outline" onClick={() => move(index - 1)}>
            上一张
          </Button>
          <div className="flex min-w-32 flex-1 items-center gap-3">
            <Slider
              aria-label="同步缩放"
              min={100}
              max={300}
              step={25}
              value={[zoom]}
              onValueChange={(v) => scale(v[0])}
            />
            {zoom}%
          </div>
          <Button variant="outline" disabled={index >= count - 1} onClick={() => move(index + 1)}>
            下一张
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
export function SourcePages({ name, chapter }: { name: string; chapter: LocalChapter }) {
  const [index, select] = useState<number>();
  const [limit, more] = useState(24);
  return (
    <div className="space-y-3 pb-3">
      <div className="library-grid small">
        {chapter.handles.slice(0, limit).map((handle, i) => (
          <button key={handle.name} className="min-w-0 text-sm" onClick={() => select(i)}>
            <span className="block aspect-[3/4]">
              <Thumbnail handle={handle} />
            </span>
            <span className="block truncate">{handle.name}</span>
          </button>
        ))}
      </div>
      {limit < chapter.files.length && (
        <Button variant="outline" onClick={() => more(limit + 24)}>
          更多图片
        </Button>
      )}
      {index !== undefined && (
        <Comparison
          data={{
            name,
            chapter: chapter.name,
            old: chapter.old,
            handles: chapter.handles,
            files: chapter.files,
            start: index,
          }}
          close={() => select(undefined)}
        />
      )}
    </div>
  );
}
