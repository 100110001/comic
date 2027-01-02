import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUp, ArrowDown, Pause, Play, X } from "lucide-react";
import type { TransferJob, WorkCommand, UploadPlan } from "../../types";
import { Panel, Choice } from "@/components/workbench";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useQueue, Meter, live } from "@/components/transfer";
import { attach, bytes, pick, scan, cleanupSource, request, problem } from "@/lib/browser-import";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
const states = {
  upload: "待上传",
  waiting: "等待入库",
  running: "入库中",
  paused: "已暂停",
  completed: "已完成",
  failed: "失败",
  cancelled: "已取消",
};
type Command = Extract<WorkCommand, { action: "control" }>["command"];
function QueueSummary() {
  const { jobs, rate, sources } = useQueue();
  const list = jobs.filter(live);
  const batch = jobs.filter((j) => j.status !== "cancelled" && (sources.has(j.id) || live(j)));
  const total = batch.reduce((n, j) => n + j.bytes, 0),
    uploaded = batch.reduce((n, j) => n + j.uploaded, 0);
  const active = list.find((j) => j.status === "running");
  const up = list.find((j) => j.status === "upload" && j.received > 0);
  return (
    <div className="mb-2 space-y-2 border-b pb-3 text-sm">
      <div className="tool-row">
        <span>
          已入库 {batch.filter((j) => j.status === "completed").length} / {batch.length} 本
        </span>
        {rate > 0 && up && (
          <span className="muted">
            {bytes(rate)}/秒 · 约{" "}
            {Math.ceil(list.reduce((n, j) => n + j.bytes - j.uploaded, 0) / rate)} 秒
          </span>
        )}
      </div>
      <Meter label="队列上传" total={total} current={uploaded} />
      {active && <Meter label="当前入库校验" current={active.verified} total={active.bytes} />}
    </div>
  );
}
function ChapterProgress({ job }: { job: TransferJob }) {
  const { token, sources } = useQueue();
  const local = sources.get(job.id)?.plan;
  const [plan, setPlan] = useState<UploadPlan>();
  const [error, showError] = useState("");
  const id = job.id;
  useEffect(() => {
    if (local) return;
    const c = new AbortController();
    void request(token, { action: "manifest", id }, c.signal)
      .then((data) => {
        if (!c.signal.aborted && data.plan) setPlan(data.plan);
      })
      .catch((e) => {
        if (!c.signal.aborted) showError(problem(e));
      });
    return () => c.abort();
  }, [id, token, local]);
  const data = local ?? plan;
  if (!data) return <p className="muted">{error || "读取章节明细…"}</p>;
  const uploading = job.received < job.count;
  const processed = uploading ? job.received : job.verified;
  let offset = 0;
  const rows = [];
  for (const ch of data.chapters) {
    const size = uploading ? ch.files.length : ch.files.reduce((sum, f) => sum + f.bytes, 0);
    const value = Math.min(size, Math.max(processed - offset, 0));
    offset += size;
    const status =
      job.status === "completed"
        ? "已入库"
        : value === size
          ? uploading
            ? "已上传"
            : "已校验"
          : value > 0
            ? Math.floor((value * 100) / size) + "%"
            : job.status === "cancelled"
              ? "已取消"
              : "等待";
    rows.push(
      <div key={ch.name} className="space-y-1 py-2">
        <div className="tool-row text-sm">
          <span className="break-all">
            {ch.name} · {ch.files.length} 张{ch.replace && " · 整章替换"}
          </span>
          <span>{status}</span>
        </div>
        <progress className="transfer-meter" aria-label={ch.name} value={value} max={size} />
      </div>,
    );
  }
  return (
    <details open>
      <summary className="font-medium">章节明细 · {rows.length}</summary>
      <div className="divide-y">{rows}</div>
    </details>
  );
}
export function QueueBoard() {
  const q = useQueue();
  const [filter, set] = useState("all");
  const [focus, select] = useState("");
  const [clean, choose] = useState<TransferJob>();
  const [dupes, include] = useState(false);
  const [empty, prune] = useState(false);
  const [notice, notify] = useState("");
  const finished = q.jobs.filter((j) => !live(j)).reverse();
  const list = [...q.jobs.filter(live), ...finished].filter(
    (j) => filter === "all" || (filter === "live" ? live(j) : j.status === filter),
  );
  const job = q.jobs.find((j) => j.id === focus);
  const source = job && q.sources.get(job.id);
  const current = q.jobs.filter(live);
  const duplicates = clean
    ? (q.sources
        .get(clean.id)
        ?.book.chapters.filter(
          (c) => c.same && !q.sources.get(clean.id)?.plan.chapters.some((ch) => ch.name === c.name),
        ) ?? [])
    : [];
  async function control(j: TransferJob, command: Command) {
    if (
      command === "cancel" &&
      !window.confirm("取消《" + j.name + "》的任务？已入库内容保留，未使用的暂存图片将移除。")
    )
      return;
    try {
      await q.command({ action: "control", id: j.id, command });
      q.retry();
    } catch (e) {
      q.fail(e);
    }
  }
  async function reconnect(j: TransferJob) {
    q.setBusy("请选择《" + j.name + "》的单本目录");
    try {
      const dir = await pick();
      const { plan } = await q.command({ action: "manifest", id: j.id });
      if (!plan) throw Error("无法恢复清单");
      const book = await scan(dir, q.token, q.setBusy);
      q.bind(j.id, attach(book, plan));
    } catch (e) {
      q.fail(e);
    } finally {
      q.setBusy("");
    }
  }
  async function remove(j: TransferJob) {
    const s = q.sources.get(j.id);
    if (!s) return;
    choose(undefined);
    q.setBusy("正在核验并清理来源…");
    try {
      const n = await cleanupSource(q.token, s, dupes, empty);
      select("");
      notify("已清理 " + n + " 张来源图片，正式书库保留。");
    } catch (e) {
      q.fail(e);
    } finally {
      q.setBusy("");
    }
  }
  return (
    <>
      <Panel
        id="tasks"
        title={"任务队列" + (current.length ? " · " + current.length : "")}
        action={
          <Choice
            label="任务状态"
            value={filter}
            onChange={set}
            options={{
              all: "全部任务",
              live: "未完成",
              completed: "已完成",
              failed: "失败",
              cancelled: "已取消",
            }}
          />
        }
      >
        {notice && <output>{notice}</output>}
        {current.length > 0 && <QueueSummary />}
        {!list.length && (
          <p className="muted py-6 text-center">
            {q.jobs.length ? "暂无匹配的任务" : "暂无任务，确认导入后按顺序执行"}
          </p>
        )}
        <div className="divide-y">
          {list.map((j) => (
            <div key={j.id} className="flex items-center gap-1 py-1">
              <button
                className="block min-w-0 flex-1 space-y-1 rounded-md p-2 text-left hover:bg-accent"
                aria-haspopup="dialog"
                onClick={() => select(j.id)}
              >
                <span className="tool-row">
                  <strong className="break-all font-medium">{j.name}</strong>
                  <span className="text-sm">
                    {j.status === "upload" && j.received > 0 ? "上传中" : states[j.status]}
                  </span>
                </span>
                <span className="muted block break-all">
                  {j.message} · {j.chapters} 章 · {bytes(j.bytes)}
                </span>
                {live(j) && j.chapter && (
                  <span className="muted block break-all">
                    {j.chapter} · {j.current}/{j.pages} 张 · {j.filename}
                  </span>
                )}
                {live(j) && (
                  <progress
                    className="transfer-meter"
                    aria-label={j.name}
                    max={j.bytes}
                    value={j.received < j.count ? j.uploaded : j.verified}
                  />
                )}
              </button>
              {live(j) && (
                <div className="flex gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={(j.status === "paused" ? "继续 " : "暂停 ") + j.name}
                    title={j.status === "paused" ? "继续" : "暂停"}
                    onClick={() => void control(j, j.status === "paused" ? "continue" : "pause")}
                  >
                    {j.status === "paused" ? <Play /> : <Pause />}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    title="取消任务"
                    aria-label={"取消 " + j.name}
                    onClick={() => void control(j, "cancel")}
                  >
                    <X />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Panel>
      {job && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) select("");
          }}
        >
          <DialogContent className="inset-y-0 right-0 left-auto h-dvh max-w-full translate-x-0 translate-y-0 content-start overflow-y-auto rounded-none sm:max-w-xl">
            <DialogTitle className="break-all pr-8">{job.name}</DialogTitle>
            <DialogDescription>
              {new Date(job.createdAt).toLocaleString()} · {job.move ? "移动" : "复制或恢复"}
            </DialogDescription>
            <div className="space-y-4">
              {q.error && (
                <p className="text-destructive" role="alert">
                  {q.error}
                </p>
              )}
              {q.busy && <output>{q.busy}</output>}
              <p className="break-all">{job.message}</p>
              <Meter
                label={"上传 " + job.received + " / " + job.count + " 张"}
                current={job.uploaded}
                total={job.bytes}
              />
              <Meter label="入库校验" current={job.verified} total={job.bytes} />
              {job.chapter && (
                <p className="break-all">
                  第 {job.chapterIndex} / {job.chapters} 章 · {job.chapter} · {job.current} /{" "}
                  {job.pages} 张 · {job.filename}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {job.status !== "cancelled" &&
                  !source &&
                  (job.received < job.count || (job.move && job.status === "completed")) && (
                    <Button disabled={!!q.busy} onClick={() => void reconnect(job)}>
                      重新授权单本目录
                    </Button>
                  )}
                {(live(job) || job.status === "failed") && (
                  <>
                    {job.status === "paused" || job.status === "failed" ? (
                      <Button onClick={() => void control(job, "continue")}>
                        {job.status === "failed" ? "重试" : "继续"}
                      </Button>
                    ) : (
                      <Button variant="outline" onClick={() => void control(job, "pause")}>
                        暂停
                      </Button>
                    )}
                    {live(job) && job.status !== "running" && (
                      <>
                        <Button
                          variant="outline"
                          disabled={
                            current.indexOf(job) < 1 ||
                            current[current.indexOf(job) - 1]?.status === "running"
                          }
                          onClick={() => void control(job, "up")}
                        >
                          <ArrowUp />
                          上移
                        </Button>
                        <Button
                          variant="outline"
                          disabled={current.at(-1) === job}
                          onClick={() => void control(job, "down")}
                        >
                          <ArrowDown />
                          下移
                        </Button>
                      </>
                    )}
                    <Button variant="outline" onClick={() => void control(job, "cancel")}>
                      取消任务
                    </Button>
                  </>
                )}
                {job.status === "completed" && (
                  <>
                    <Link
                      className="quick-action"
                      to={
                        "/library?keyword=" +
                        encodeURIComponent(job.name.replace(/^\[[^\]]+\]\s*/, ""))
                      }
                    >
                      查看漫画
                    </Link>
                    {job.move && source && (
                      <Button
                        disabled={!!q.busy}
                        variant="outline"
                        onClick={() => {
                          include(false);
                          prune(false);
                          choose(job);
                        }}
                      >
                        清理来源
                      </Button>
                    )}
                  </>
                )}
              </div>
              <ChapterProgress key={job.id} job={job} />
            </div>
          </DialogContent>
        </Dialog>
      )}
      {clean && (
        <Dialog open onOpenChange={() => choose(undefined)}>
          <DialogContent>
            <DialogTitle>确认清理来源文件</DialogTitle>
            <DialogDescription className="break-all">
              永久移除《{clean.name}》已入库的 {clean.count} 张来源图片（{bytes(clean.bytes)}
              ）。清理前重新核对书库与来源，失败时已移除的文件不会回滚。
            </DialogDescription>
            <Label>
              <Checkbox
                disabled={!duplicates.length}
                checked={dupes}
                onCheckedChange={(v) => include(v === true)}
              />
              同时清理已核对相同的其他章节（{duplicates.length} 章，
              {duplicates.reduce((n, c) => n + c.files.length, 0)} 张）
            </Label>
            <Label>
              <Checkbox checked={empty} onCheckedChange={(v) => prune(v === true)} />
              移除清理后为空的章节目录
            </Label>
            {dupes && (
              <p className="break-all text-sm">{duplicates.map((c) => c.name).join("、")}</p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => choose(undefined)}>
                取消
              </Button>
              <Button variant="destructive" onClick={() => void remove(clean)}>
                确认永久移除
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
