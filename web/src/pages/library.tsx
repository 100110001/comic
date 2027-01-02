import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, FolderOpen, LayoutGrid, List, Search } from "lucide-react";
import type { Comic, ComicDetail, ChapterImage, Pagination } from "../../types";
import { apiFetch } from "@/lib/api-fetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Table,
  TableRow,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
} from "@/components/ui/table";
import { Panel, Choice } from "@/components/workbench";

function useCatalog<T>(url: string) {
  const [state, update] = useState<{ url: string; data?: T; total?: number; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort("timeout"), 15000);
    void (async () => {
      try {
        const res = await apiFetch(url, { cache: "no-store", signal: controller.signal });
        const json = (await res.json()) as {
          code: number;
          data: T;
          message: string;
        } & Partial<Pagination>;
        if (!res.ok || json.code !== 0 || !json.data) throw Error(json.message || "请求失败");
        if (!controller.signal.aborted) update({ url, data: json.data, total: json.total });
      } catch (e) {
        if (!controller.signal.aborted || controller.signal.reason === "timeout")
          update({
            url,
            error: controller.signal.aborted
              ? "读取超时"
              : e instanceof Error
                ? e.message
                : "读取失败",
          });
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, [url]);
  return state?.url === url ? state : { url };
}
function Chapter({ id }: { id: number }) {
  const { data, error } = useCatalog<ChapterImage[]>("/api/chapters/" + id + "/images");
  const [index, select] = useState<number>();
  const page = data?.[index ?? -1];
  if (!data) return <p aria-live="polite">{error || "正在读取图片…"}</p>;
  return (
    <div className="space-y-3">
      <div className="library-grid small">
        {data.map((image, i) => (
          <button key={image.id} onClick={() => select(i)}>
            <img
              loading="lazy"
              className="aspect-[3/4] w-full rounded object-cover"
              src={image.url}
              alt={image.filename}
            />
            <span className="block truncate text-sm">{image.filename}</span>
          </button>
        ))}
      </div>
      {page && index !== undefined && (
        <Dialog open onOpenChange={() => select(undefined)}>
          <DialogContent className="sm:max-w-[90vw]">
            <DialogTitle className="break-all pr-6">{page.filename}</DialogTitle>
            <DialogDescription>
              {index + 1} / {data.length} 张
            </DialogDescription>
            <img
              className="mx-auto max-h-[65dvh] object-contain"
              src={page.url}
              alt={page.filename}
            />
            <div className="tool-row">
              <Button variant="outline" disabled={!index} onClick={() => select(index - 1)}>
                上一张
              </Button>
              <Button disabled={index === data.length - 1} onClick={() => select(index + 1)}>
                下一张
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
function BookDetail({ id }: { id: number }) {
  const { data, error } = useCatalog<ComicDetail>("/api/comics/" + id);
  const [chapter, setChapter] = useState<number>();
  const [query, filter] = useState("");
  const [message, setMessage] = useState("");
  async function open() {
    if (!window.confirm("在后端电脑上打开这本漫画所在的文件夹？")) return;
    try {
      const res = await apiFetch("/api/comics/" + id + "/open-directory", { method: "POST" });
      const body = await res.json();
      setMessage(body.code === 0 ? "已请求打开目录" : body.message);
    } catch {
      setMessage("无法打开目录");
    }
  }
  return (
    <>
      <DialogTitle className="break-all pr-6">{data?.title ?? "漫画详情"}</DialogTitle>
      <DialogDescription>
        {data
          ? (data.author ?? "未知作者") +
            " · " +
            data.chapterCount +
            " 章 · " +
            data.imageCount +
            " 张"
          : error || "读取中…"}
      </DialogDescription>
      {data && (
        <>
          <div className="tool-row">
            <Button variant="outline" onClick={() => void open()}>
              <FolderOpen />
              打开目录
            </Button>
            <span className="muted">首次入库 {data.createdAt ?? "—"}</span>
          </div>
          {message && <p aria-live="polite">{message}</p>}
          <Input
            value={query}
            onChange={(e) => filter(e.target.value)}
            placeholder="筛选章节"
            aria-label="筛选章节"
          />
          <div className="divide-y">
            {data.chapters
              .filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase()))
              .map((c) => (
                <div key={c.id}>
                  <button
                    className="flex w-full items-center gap-3 py-2 text-left"
                    aria-expanded={chapter === c.id}
                    onClick={() => setChapter(chapter === c.id ? undefined : c.id)}
                  >
                    {c.previewUrl && (
                      <img
                        loading="lazy"
                        src={c.previewUrl}
                        alt=""
                        className="h-14 w-11 rounded object-cover"
                      />
                    )}
                    <span className="grow break-all">{c.title}</span>
                    <span className="muted shrink-0">
                      {c.imageCount} 张 · {chapter === c.id ? "收起" : "查看"}
                    </span>
                  </button>
                  {chapter === c.id && <Chapter id={c.id} />}
                </div>
              ))}
          </div>
        </>
      )}
    </>
  );
}
function Cover({ book }: { book: Comic }) {
  return book.coverUrl ? (
    <img
      loading="lazy"
      className="aspect-[3/4] w-full rounded-md object-cover"
      src={book.coverUrl}
      alt=""
    />
  ) : (
    <div className="grid aspect-[3/4] place-items-center rounded-md bg-secondary">
      <BookOpen />
    </div>
  );
}
function readGrid() {
  try {
    return localStorage.getItem("comic.admin.grid") === "1";
  } catch {
    return false;
  }
}
export function LibraryPage() {
  const [grid, setGrid] = useState(readGrid);
  const [search, setSearch] = useState(new URLSearchParams(location.search).get("keyword") ?? "");
  const [keyword, apply] = useState(search);
  const [sort, order] = useState("updated");
  const [page, go] = useState(1);
  const [selected, select] = useState<number>();
  const { data, error, total } = useCatalog<Comic[]>(
    "/api/comics?" +
      new URLSearchParams({
        pageSize: "24",
        pageOffset: String(page),
        sort,
        ...(keyword ? { keyword } : {}),
      }),
  );
  const pages = Math.max(1, Math.ceil((total ?? 0) / 24));
  function view(v: boolean) {
    setGrid(v);
    try {
      localStorage.setItem("comic.admin.grid", v ? "1" : "0");
    } catch {
      /* 当前会话继续 */
    }
  }
  return (
    <Panel
      title={total === undefined ? "全部漫画" : "共 " + total + " 本"}
      action={
        <div className="flex flex-wrap gap-4">
          <Link className="quick-action" to="/import">
            导入漫画
          </Link>
          <Link className="quick-action" to="/maintenance">
            书库维护
          </Link>
        </div>
      }
    >
      <form
        className="mb-4 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          apply(search.trim());
          go(1);
        }}
      >
        <Input
          className="min-w-32 flex-1"
          aria-label="漫画名或作者"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索漫画名或作者"
        />
        <Button type="submit">
          <Search />
          搜索
        </Button>
        <Choice
          label="排序"
          value={sort}
          onChange={(v) => {
            order(v);
            go(1);
          }}
          options={{ updated: "章节更新", recent: "最近入库", title: "漫画名称" }}
        />
        <Button
          type="button"
          variant={grid ? "outline" : "default"}
          aria-pressed={!grid}
          onClick={() => view(false)}
        >
          <List />
          表格
        </Button>
        <Button
          type="button"
          variant={grid ? "default" : "outline"}
          aria-pressed={grid}
          onClick={() => view(true)}
        >
          <LayoutGrid />
          网格
        </Button>
      </form>
      {!data?.length ? (
        <p className="py-10 text-center" aria-live="polite">
          {error || (data ? "没有匹配的漫画" : "正在读取书库…")}
        </p>
      ) : grid ? (
        <div className="library-grid">
          {data.map((b) => (
            <button className="min-w-0 space-y-1 text-left" key={b.id} onClick={() => select(b.id)}>
              <Cover book={b} />
              <strong className="block truncate font-medium">{b.title}</strong>
              <span className="muted block truncate">
                {b.author ?? "未知作者"} · {b.chapterCount} 章
              </span>
            </button>
          ))}
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {["漫画", "作者", "章节", "图片", "首次入库", "章节更新"].map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((b) => (
              <TableRow key={b.id}>
                <TableCell>
                  <button
                    className="flex items-center gap-3 text-left text-base hover:underline"
                    onClick={() => select(b.id)}
                  >
                    <span className="w-10 shrink-0">
                      <Cover book={b} />
                    </span>
                    <span className="whitespace-normal break-all">{b.title}</span>
                  </button>
                </TableCell>
                <TableCell>{b.author ?? "—"}</TableCell>
                <TableCell>{b.chapterCount}</TableCell>
                <TableCell>{b.imageCount}</TableCell>
                <TableCell>{b.createdAt?.slice(0, 10) ?? "—"}</TableCell>
                <TableCell>{b.latestChapterAt?.slice(0, 10) ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <nav aria-label="书库翻页" className="pagination mt-4">
        <Button variant="outline" disabled={page === 1} onClick={() => go(page - 1)}>
          上一页
        </Button>
        <span>
          {page} / {pages}
        </span>
        <Button variant="outline" disabled={page >= pages} onClick={() => go(page + 1)}>
          下一页
        </Button>
      </nav>
      <Dialog
        open={!!selected}
        onOpenChange={(v) => {
          if (!v) select(undefined);
        }}
      >
        <DialogContent className="inset-y-0 right-0 left-auto h-dvh max-w-full translate-x-0 translate-y-0 content-start overflow-y-auto rounded-none sm:max-w-xl">
          {selected && <BookDetail id={selected} />}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
