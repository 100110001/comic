import { useState } from "react";
import { Link } from "react-router-dom";
import { FolderOpen, FolderPlus, Upload, ChevronRight } from "lucide-react";
import { Panel, Choice } from "@/components/workbench";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

import { useQueue, TransferShell, live } from "@/components/transfer";
import { SourcePages, Thumbnail } from "@/components/page-comparison";
import {
  attach,
  scanFolder,
  makePlan,
  bytes,
  type LocalBook,
  type LocalChapter,
} from "@/lib/browser-import";
import { QueueSummary, QueueBoard } from "./tasks";

function summarize(b: LocalBook) {
  const added = b.chapters.filter((c) => !c.old).length,
    conflict = b.chapters.filter((c) => c.old && !c.same).length;
  return (
    [added && added + " 章新增", conflict && conflict + " 章冲突"].filter(Boolean).join(" · ") ||
    "已存在"
  );
}
function total(list: LocalChapter[]) {
  return list.reduce((n, ch) => n + ch.files.reduce((s, f) => s + f.bytes, 0), 0);
}
export function ImportPage() {
  const q = useQueue();
  const { books, setBooks, move, setMove, busy, setBusy } = q;
  const [index, select] = useState(0);
  const [open, expand] = useState("");
  const book = books[index] ?? books[0];
  const pending = books.filter((b) => b.chapters.some((c) => c.selected));
  const chapters = pending.flatMap((b) => b.chapters.filter((c) => c.selected));
  const replacements = chapters.filter((c) => c.old);
  async function choose() {
    setBusy("等待选择目录…");
    q.setError("");
    try {
      await scanFolder(q.token, setBusy, (b) => setBooks((list) => [...list, b]));
    } catch (e) {
      q.fail(e);
    } finally {
      setBusy("");
    }
  }
  async function submit() {
    if (
      !window.confirm(
        "将 " +
          pending.length +
          " 本、" +
          chapters.length +
          " 章加入队列。" +
          (replacements.length ? "备份并替换 " + replacements.length + " 个冲突章节。" : "") +
          (move ? "入库后另行确认清理来源。" : "保留来源文件。"),
      )
    )
      return;
    setBusy("正在创建任务…");
    try {
      for (const b of pending) {
        const plan = makePlan(b, move);
        const { job } = await q.command({ action: "enqueue", plan, confirmed: true });
        if (!job) throw Error("未能创建上传任务");
        q.bind(job.id, attach(b, plan));
        setBooks((prev) => prev.filter((v) => v !== b));
      }
      select(0);
    } catch (e) {
      q.fail(e);
    } finally {
      setBusy("");
    }
  }
  function change(b: LocalBook, selected: boolean, target?: LocalChapter) {
    setBooks((list) =>
      list.map((v) =>
        v !== b
          ? v
          : {
              ...b,
              chapters: b.chapters.map((c) =>
                (target ? c === target : !c.old || !selected) ? { ...c, selected } : c,
              ),
            },
      ),
    );
  }
  return (
    <TransferShell>
      <div className="tool-row">
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!!busy}
            variant={books.length ? "outline" : "default"}
            onClick={() => void choose()}
          >
            <FolderPlus />
            {books.length ? "添加目录" : "选择目录"}
          </Button>
          <Choice
            value={move ? "move" : "copy"}
            label="导入方式"
            onChange={(v) => setMove(v === "move")}
            disabled={!!busy}
            options={{ copy: "复制 · 保留来源", move: "移动 · 入库后确认清理" }}
          />
          {books.length > 0 && (
            <Button
              variant="ghost"
              disabled={!!busy}
              onClick={() => {
                setBooks([]);
                select(0);
              }}
            >
              清空预览
            </Button>
          )}
        </div>
        <Link className="quick-action" to="/tasks">
          查看任务队列 <ChevronRight size={16} />
        </Link>
      </div>
      {busy && (
        <output className="block break-all">
          {busy}
          <progress className="transfer-meter mt-2" aria-label="扫描中" />
        </output>
      )}
      {book && q.jobs.some(live) && <QueueSummary />}
      {!book && (q.jobs.some(live) || q.sources.size > 0) ? (
        <QueueBoard recent />
      ) : !book ? (
        <div className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-card p-6 text-center">
          <FolderOpen size={42} strokeWidth={1.25} />
          <h2 className="text-lg font-medium">选择一本漫画或一批漫画的上级目录</h2>
          <p className="muted">
            仅识别「漫画 / original / 章节 / 图片」。扫描时核对内容，确认后才上传。
          </p>
          <p className="muted">上传期间请保持此标签页打开，可以切换后台页面。</p>
        </div>
      ) : (
        <>
          <div className="transfer-split">
            <Panel
              title={"扫描结果 · " + books.length + " 本"}
              action={
                <Button
                  variant="outline"
                  disabled={!!busy}
                  onClick={() =>
                    setBooks(
                      books.map((b) => ({
                        ...b,
                        chapters: b.chapters.map((c) => ({ ...c, selected: !c.old })),
                      })),
                    )
                  }
                >
                  仅选全部新增
                </Button>
              }
            >
              <div className="divide-y">
                {books.map((b, i) => {
                  const n = b.chapters.filter((c) => c.selected).length;
                  return (
                    <div
                      className={
                        "flex items-center gap-3 rounded-md p-2 " + (b === book ? "bg-accent" : "")
                      }
                      key={i + b.dir.name}
                    >
                      <Checkbox
                        aria-label={"选择 " + b.dir.name}
                        disabled={!!busy || (!n && !b.chapters.some((c) => !c.old))}
                        checked={
                          n === 0
                            ? false
                            : n === b.chapters.filter((c) => !c.same).length
                              ? true
                              : "indeterminate"
                        }
                        onCheckedChange={() => change(b, !n)}
                      />
                      <button
                        className="flex min-w-0 grow items-center gap-3 text-left"
                        onClick={() => {
                          select(i);
                          expand("");
                        }}
                      >
                        <span className="block h-16 w-12 shrink-0">
                          <Thumbnail handle={b.chapters[0]?.handles[0]} />
                        </span>
                        <span className="min-w-0 flex-1 break-all">
                          <span className="font-medium">{b.dir.name}</span>
                          <span
                            className={b.error ? "block text-sm text-destructive" : "muted block"}
                          >
                            {b.error ??
                              b.chapters.length +
                                " 章 · " +
                                bytes(total(b.chapters)) +
                                " · " +
                                summarize(b)}
                          </span>
                        </span>
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </Panel>
            <Panel
              title={book.dir.name}
              note={book.error ?? "默认仅勾选新增章节。展开章节查看图片，点击缩略图对比。"}
            >
              <div className="divide-y">
                {book.chapters.map((c) => (
                  <div key={c.name}>
                    <div className="flex items-center gap-3 py-2">
                      <Checkbox
                        aria-label={"选择 " + c.name}
                        disabled={c.same || !!busy}
                        checked={c.selected}
                        onCheckedChange={(v) => change(book, v === true, c)}
                      />
                      <button
                        aria-expanded={open === c.name}
                        className="flex min-h-10 min-w-0 grow flex-wrap items-center justify-between gap-2 text-left"
                        onClick={() => expand(open === c.name ? "" : c.name)}
                      >
                        <span className="break-all">{c.name}</span>
                        <span className="muted">
                          {c.files.length} 张{c.old && " / 库内 " + c.old.files.length + " 张"} ·{" "}
                          {bytes(total([c]))}
                        </span>
                        <span className={c.old && !c.same ? "text-sm text-destructive" : "text-sm"}>
                          {c.same
                            ? "相同 · 跳过"
                            : c.old
                              ? c.selected
                                ? "备份并替换"
                                : "冲突 · 跳过"
                              : "新增"}
                        </span>
                      </button>
                    </div>
                    {open === c.name && <SourcePages name={book.dir.name} chapter={c} />}
                  </div>
                ))}
              </div>
            </Panel>
          </div>
          <div className="tool-row sticky bottom-2 rounded-lg border bg-card p-4 shadow-sm">
            <span>
              已选 {pending.length} 本 · {chapters.length} 章 · {bytes(total(chapters))}
              {replacements.length > 0 && " · 替换 " + replacements.length + " 章"}
            </span>
            <Button disabled={!pending.length || !!busy} onClick={() => void submit()}>
              <Upload />
              确认加入队列
            </Button>
          </div>
        </>
      )}
    </TransferShell>
  );
}
