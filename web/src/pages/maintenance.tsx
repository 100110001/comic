import { SnapshotPanel } from "@/components/snapshots";
import { Report } from "@/components/report";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { displayStatus, duration } from "@/lib/maintenance-status";
import { Link, useSearchParams } from "react-router-dom";
import { bytes as formatBytes } from "@/lib/browser-import";
import { MaintenanceResult } from "@/components/maintenance-result";
import {
  labels,
  states,
  stages,
  listJobs,
  getJob,
  submitJob,
  MaintenanceUnauthorized,
} from "@/lib/maintenance";
import { useCallback, useEffect, useRef, useState } from "react";
import { Choice, Panel } from "@/components/workbench";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { MaintenanceInput, MaintenanceJob as Job, MaintenanceSummary } from "../../types";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type WriteInput = Extract<MaintenanceInput, { confirmed: true }>;

export function MaintenancePage() {
  const [search, setSearch] = useSearchParams();
  const tab =
    search.get("tab") === "database"
      ? "database"
      : search.get("tab") === "sync"
        ? "sync"
        : "health";
  const [database, setDatabase] = useState<{
    id: string;
    info: import("../../types").DatabaseResult;
  } | null>(null);
  const [checked, setChecked] = useState("");
  const latest = useRef("");
  const [books, setBooks] = useState(search.get("comic") ?? "");
  const ids = Array.from(
    new Set(
      books
        .trim()
        .split(/[,，\s]+/)
        .map(Number),
    ),
  );
  const valid = ids.length <= 100 && ids.every((id) => Number.isSafeInteger(id) && id > 0);
  const [login, setLogin] = useState(false);
  const [now, setNow] = useState(Date.now);
  const pending = useRef<AbortController | null>(null);
  const [input, setInput] = useState("");
  const [token, setAdmin] = useState("");
  const [jobs, setJobs] = useState<MaintenanceSummary[]>([]);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<Job | null>(null);
  const [detailError, setDetailError] = useState("");
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [error, setError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [updated, setUpdated] = useState("");
  const [confirmation, setConfirmation] = useState<WriteInput | null>(null);
  const revision = useRef(0);
  const [filter, setFilter] = useState("all");
  const isActive = (job: MaintenanceSummary) =>
    job.status === "running" || job.status === "finalizing" || job.terminationPending;
  const active = jobs.some(isActive);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  useEffect(
    () => () => {
      revision.current++;
      pending.current?.abort();
    },
    [],
  );
  const visible = jobs.filter(
    (job) =>
      filter === "all" ||
      (isActive(job)
        ? filter === "active"
        : filter === "failed"
          ? displayStatus(job) === "failed" || job.status === "interrupted"
          : displayStatus(job) === filter),
  );
  const selectedJob = jobs.find((job) => job.id === selected);

  const resetConnection = useCallback(() => {
    revision.current++;
    pending.current?.abort();
    pending.current = null;
    setSubmitting(false);
    setLogin(false);
    setAdmin("");
    setInput("");
    setJobs([]);
    setDatabase(null);
    setChecked("");
    latest.current = "";
    setBooks("");
    setDetail(null);
    setSelected("");
    setUpdated("");
    setConfirmation(null);
    setConnectionError("");
    setError("");
    setDetailError("");
    setFilter("all");
  }, []);
  useEffect(() => {
    window.addEventListener("pagehide", resetConnection);
    return () => window.removeEventListener("pagehide", resetConnection);
  }, [resetConnection]);
  const disconnectUnauthorized = useCallback(
    (cause: MaintenanceUnauthorized) => {
      resetConnection();
      setError(cause.message + "。请核对维护凭据后重新连接。");
    },
    [resetConnection],
  );
  useEffect(() => {
    if (!token) return;
    let stopped = false;
    let inFlight = false;
    let controller: AbortController | undefined;
    const refresh = async () => {
      if (inFlight || stopped) return;
      inFlight = true;
      const started = revision.current;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 10000);
      try {
        const data = await listJobs(token, controller.signal);
        if (!stopped && started === revision.current) {
          setNow(Date.now());
          setJobs(data);
          setUpdated(new Date().toLocaleTimeString());
          setConnectionError("");
        }
      } catch (cause) {
        if (!stopped && started === revision.current) {
          if (cause instanceof MaintenanceUnauthorized) disconnectUnauthorized(cause);
          else setConnectionError(cause instanceof Error ? cause.message : "任务列表读取失败");
        }
      } finally {
        clearTimeout(timeout);
        inFlight = false;
      }
    };
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 2500);
    return () => {
      stopped = true;
      clearInterval(timer);
      controller?.abort();
    };
  }, [token, disconnectUnauthorized]);

  useEffect(() => {
    if (
      !selected ||
      !token ||
      selectedJob?.status === "running" ||
      selectedJob?.status === "finalizing"
    )
      return;
    let disposed = false;
    const started = revision.current;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort("timeout"), 10000);
    void getJob(selected, token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted && !disposed && started === revision.current) {
          setDetail(data);
          if (data.operation === "database" && data.result && data.id === latest.current) {
            setDatabase({ id: data.id, info: data.result });
            if (data.result.action === "check")
              setChecked(
                new Date(data.completedAt ?? data.startedAt).toLocaleString() +
                  " · " +
                  data.result.message,
              );
          }
          setDetailError("");
        }
      })
      .catch((cause) => {
        if (disposed || started !== revision.current) return;
        if (cause instanceof MaintenanceUnauthorized) return disconnectUnauthorized(cause);
        setDetailError(
          controller.signal.reason === "timeout"
            ? "任务详情读取超时，请重试"
            : cause instanceof Error
              ? cause.message
              : "任务详情读取失败",
        );
      })
      .finally(() => clearTimeout(timer));
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [
    selected,
    selectedJob?.status,
    selectedJob?.terminationPending,
    token,
    detailAttempt,
    disconnectUnauthorized,
  ]);

  async function submit(operation: MaintenanceInput) {
    if (submitting || active || connectionError || !token || !updated) return;
    setSubmitting(true);
    setError("");
    const started = revision.current;
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const data = await submitJob(operation, token, controller.signal);
      if (started !== revision.current) return;
      // 提交前发出的轮询可能稍后才返回，不能覆盖刚创建的任务。
      revision.current++;
      setDetail(null);
      setDetailError("");
      setNow(Date.parse(data.startedAt));
      setJobs((previous) => [data, ...previous.filter((job) => job.id !== data.id)].slice(0, 20));
      if (data.operation === "database") latest.current = data.id;
      setSelected(data.id);
    } catch (cause) {
      if (started !== revision.current) return;
      if (cause instanceof MaintenanceUnauthorized) return disconnectUnauthorized(cause);
      setError(
        cause instanceof Error
          ? `${cause.message}；若提交超时，请先刷新列表确认，勿重复提交。`
          : "任务提交失败",
      );
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) {
        pending.current = null;
        setSubmitting(false);
      }
    }
  }

  useEffect(() => {
    if (selected) {
      const panel = document.getElementById("job-result");
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: "start" });
    }
  }, [selected, detailAttempt]);
  const busy = !!token && (!updated || !!connectionError || submitting || active);
  const disabled = !token || busy;
  const withConnection = (action: () => void) => {
    if (!token) setLogin(true);
    else if (!busy) action();
  };
  const preview = (values: number[], rename = false) =>
    withConnection(
      () =>
        void submit({
          operation: "review",
          scope: rename ? { kind: "rename", id: values[0] } : { kind: "order", ids: values },
        }),
    );
  const rowActions = (row: import("../../types").ReportRow) =>
    !row.comicId ? null : (
      <div className="flex flex-wrap gap-2">
        {["缺失漫画", "疑似改名", "失效索引"].includes(row.kind) && (
          <Button
            size="sm"
            disabled={busy}
            variant="outline"
            onClick={() => preview([row.comicId!], true)}
          >
            核对改名
          </Button>
        )}
        {["封面异常", "章节排序"].includes(row.kind) && (
          <>
            <Button
              size="sm"
              disabled={busy}
              variant="outline"
              onClick={() => preview([row.comicId!])}
            >
              预览修复
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                setBooks([...new Set([...ids.filter((v) => v > 0), row.comicId])].join(","))
              }
            >
              加入批量修复
            </Button>
          </>
        )}
      </div>
    );
  const statusLabels = { ...states, waiting: "等待启动", partial: "部分完成" };
  return (
    <div className="space-y-4">
      <Tabs
        value={tab}
        onValueChange={(value) => {
          const next = new URLSearchParams(search);
          if (value !== "health") next.set("tab", value);
          else next.delete("tab");
          setSearch(next);
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList variant="line" aria-label="维护操作">
            <TabsTrigger value="health">书库体检</TabsTrigger>
            <TabsTrigger value="sync">全库同步</TabsTrigger>
            <TabsTrigger value="database">数据库备份</TabsTrigger>
          </TabsList>
          <div className="flex flex-wrap items-center gap-2">
            {token && (
              <output className="muted">
                {connectionError
                  ? "连接异常"
                  : !updated
                    ? "正在连接"
                    : submitting
                      ? "正在提交"
                      : active
                        ? "任务进行中"
                        : "已连接"}
                {updated && <span className="hidden sm:inline"> · {updated}</span>}
              </output>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => (token ? resetConnection() : setLogin(true))}
            >
              {token ? "断开" : "连接维护"}
            </Button>
          </div>
        </div>
        {(error || connectionError) && (
          <p role="alert" className="text-destructive">
            {error || connectionError}
          </p>
        )}
        <Dialog
          open={login}
          onOpenChange={(open) => {
            setLogin(open);
            if (!open) setInput("");
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>连接书库维护</DialogTitle>
              <DialogDescription>
                输入服务端 MAINTENANCE_TOKEN。切换标签保持连接，离开书库维护后清除凭据。
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const value = input.trim();
                if (value.length < 32 || value.length > 256) return;
                setInput("");
                setLogin(false);
                setError("");
                setAdmin(value);
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="maintenance-token">维护凭据</Label>
                <Input
                  id="maintenance-token"
                  type="password"
                  autoComplete="off"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="32 至 256 个字符"
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setInput("");
                    setLogin(false);
                  }}
                >
                  取消
                </Button>
                <Button
                  type="submit"
                  disabled={input.trim().length < 32 || input.trim().length > 256}
                >
                  连接
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        <TabsContent value="health">
          <Panel
            title="检查书库"
            action={
              <Button
                disabled={busy}
                onClick={() => withConnection(() => void submit({ operation: "library-health" }))}
              >
                开始检查
              </Button>
            }
          >
            <p>
              检查空章节、未入库图片、失效索引、疑似重复目录和文件名跳号。只读检查，不会自动修复。
            </p>
            <Link to="/import" className="quick-action mt-2">
              添加新书或章节请前往「导入漫画」
            </Link>
            <details className="maintenance-tools" open={!!books || undefined}>
              <summary>
                其他维护工具 <span className="muted">目录整理预览、章节排序修复</span>
              </summary>
              <div className="tool-list">
                <div className="tool-row">
                  <div>
                    <h3>目录整理预览</h3>
                    <p className="muted">查看迁入 original 的建议，不移动文件。</p>
                  </div>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      withConnection(() => void submit({ operation: "preview-organize" }))
                    }
                  >
                    预览目录整理
                  </Button>
                </div>
                <div className="space-y-2 py-3">
                  <Label htmlFor="repair-ids">改名关联与排序、封面修复</Label>
                  <Input
                    id="repair-ids"
                    placeholder="输入漫画 ID，批量修复用逗号分隔，最多 100 本"
                    value={books}
                    onChange={(e) => setBooks(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      disabled={busy || !valid || ids.length !== 1}
                      onClick={() => preview(ids, true)}
                    >
                      核对改名
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy || !valid}
                      onClick={() => preview(ids)}
                    >
                      预览修复{valid ? " · " + ids.length + " 本" : ""}
                    </Button>
                  </div>
                </div>
              </div>
            </details>
          </Panel>
        </TabsContent>
        <TabsContent value="sync">
          <Panel
            title="同步前预览"
            action={
              <Button
                disabled={busy}
                onClick={() => withConnection(() => void submit({ operation: "preview-missing" }))}
              >
                预览同步差异
              </Button>
            }
          >
            <p>
              核对新增、索引变更、缺失和恢复，再确认全库同步。仅接受「漫画 / original / 章节 /
              图片」。
            </p>
            <p className="muted mt-2">
              缺失超过 10 本或原可见漫画的 20% 时，系统会阻止同步。关闭页面不会取消已提交的任务。
            </p>
          </Panel>
        </TabsContent>
        <TabsContent value="database">
          <SnapshotPanel
            key={database?.id ?? (token ? "connected" : "guest")}
            session={{ token, unauthorized: disconnectUnauthorized }}
            disabled={busy}
            data={database?.info ?? null}
            checked={checked}
            run={(command) => withConnection(() => void submit({ operation: "database", command }))}
          />
        </TabsContent>
      </Tabs>
      {selected && (
        <Panel
          id="job-result"
          action={
            <Button
              variant="ghost"
              onClick={() => {
                setSelected("");
                setDetail(null);
                setDetailError("");
              }}
            >
              收起结果
            </Button>
          }
          title={selectedJob ? `${labels[selectedJob.operation]}结果` : "任务结果"}
        >
          {selectedJob && (
            <p>
              {statusLabels[displayStatus(selectedJob)]} · {duration(selectedJob, now)}
              {selectedJob.counts &&
                ` · 成功 ${selectedJob.counts.succeeded} 本 · 失败 ${selectedJob.counts.failed} 本`}
            </p>
          )}
          <p className="muted break-all">任务编号：{selected}</p>
          {detailError && (
            <div className="mt-3 flex items-center gap-3">
              <p role="alert">{detailError}</p>
              <Button
                variant="outline"
                onClick={() => {
                  setDetailError("");
                  setDetailAttempt((value) => value + 1);
                }}
              >
                重新读取结果
              </Button>
            </div>
          )}
          {selectedJob?.terminationPending && (
            <p role="alert" className="mt-3">
              已请求终止，尚未确认维护进程退出；暂不能启动新任务。
            </p>
          )}
          {selectedJob?.status === "running" && selectedJob.stage !== "starting" && (
            <p className="mt-3">
              正在执行：{stages[selectedJob.stage ?? "starting"] ?? "处理中"}。
            </p>
          )}
          {selectedJob?.status === "running" &&
            selectedJob.progress &&
            (selectedJob.operation !== "sync" || selectedJob.stage === "import") && (
              <output>
                {selectedJob.progress.current > 0
                  ? "第 " +
                    selectedJob.progress.current +
                    " / " +
                    selectedJob.progress.total +
                    " 本"
                  : "正在复核所选 " + selectedJob.progress.total + " 本 "}
                {selectedJob.progress.totalBytes > 0 && (
                  <>
                    · 已复制并校验 {formatBytes(selectedJob.progress.bytes)} /{" "}
                    {formatBytes(selectedJob.progress.totalBytes)}
                  </>
                )}
              </output>
            )}
          {selectedJob?.status === "finalizing" && (
            <p className="mt-3">正在处理主服务缓存，完成前不能启动新任务。</p>
          )}
          {selectedJob?.mainCache && (
            <p className="mt-3">
              主服务缓存：
              {
                {
                  paused: "维护期间暂停",
                  invalidated: "已失效，可以重新读取",
                  disabled: "已停用，读取绕过缓存。检查维护日志，排除故障后重启后端",
                }[selectedJob.mainCache]
              }
            </p>
          )}
          {detail?.id === selected && detail?.message && (
            <p role="alert" className="mt-3">
              {detail.message}
              {detail.operation === "preview-missing" && (
                <Link to="?tab=health" className="underline">
                  前往体检核对异常目录
                </Link>
              )}
            </p>
          )}
          {detail?.id === selected &&
            detail?.result &&
            (detail.operation === "preview-organize" ? (
              <>
                <p>
                  检查 {detail.result.directories} 个目录 · 冲突或错误 {detail.result.issues} 项
                </p>
                <p className="muted">
                  点击书名查看迁入前后的层级。这里只做预览，实际整理请停服并备份，再使用离线整理命令。整理后重新预览同步并体检。
                </p>
                <Report
                  key={detail.id}
                  id={detail.id}
                  session={{ token, unauthorized: disconnectUnauthorized }}
                />
              </>
            ) : detail.operation === "review" || detail.operation === "apply-review" ? (
              <div className="space-y-3 break-all">
                <p>{detail.result.note}</p>
                {detail.result.cache === "skipped" && (
                  <p role="alert">子进程缓存清理失败，请核对缓存。</p>
                )}
                {detail.operation === "review" &&
                  !detail.result.stamp &&
                  detail.result.scope.kind === "rename" && (
                    <Report
                      key={detail.id}
                      id={detail.id}
                      session={{ token, unauthorized: disconnectUnauthorized }}
                    />
                  )}
                {detail.operation === "review" && detail.result.stamp && (
                  <>
                    <Report
                      key={detail.id}
                      id={detail.id}
                      session={{ token, unauthorized: disconnectUnauthorized }}
                    />
                    <Button
                      disabled={disabled}
                      onClick={() =>
                        setConfirmation({
                          operation: "apply-review",
                          confirmed: true,
                          previewId: detail.id,
                        })
                      }
                    >
                      {detail.result.scope.kind === "rename"
                        ? "确认关联新目录"
                        : "确认修复所选漫画"}
                    </Button>
                  </>
                )}
                {detail.result.items.map((item) => (
                  <p key={item.id}>
                    #{item.id} · {item.message}
                  </p>
                ))}
                {detail.operation === "apply-review" && (
                  <Button
                    disabled={disabled}
                    onClick={() => void submit({ operation: "library-health" })}
                  >
                    重新检查书库
                  </Button>
                )}
              </div>
            ) : detail.operation === "library-health" ? (
              <>
                <p>
                  已检查 {detail.result.images} 张图片，发现 {detail.result.total} 项需核对。
                </p>
                {detail.result.total > 0 && (
                  <>
                    <Link className="underline" to="?tab=sync">
                      核对全库同步
                    </Link>
                    <Report
                      actions={rowActions}
                      key={detail.id}
                      id={detail.id}
                      session={{ token, unauthorized: disconnectUnauthorized }}
                    />
                  </>
                )}
              </>
            ) : detail.operation === "preview-missing" && detail.result.fingerprint ? (
              <>
                <p>
                  扫描 {detail.result.scannedComics} 本 · 未变化 {detail.result.unchanged} 本 ·
                  将隐藏 {detail.result.candidateCount} 本 · 归属不明跳过{" "}
                  {detail.result.unknownRootSkipped} 本
                </p>
                <p className="muted">
                  原可见 {detail.result.missingGuard.visibleBeforeImport} 本。
                  {detail.result.missingGuard.blocked
                    ? "超过保护阈值，禁止同步，请检查挂载。"
                    : "确认后按完整书库执行，筛选只影响显示范围。"}
                </p>
                <Report
                  actions={rowActions}
                  key={detail.id}
                  id={detail.id}
                  session={{ token, unauthorized: disconnectUnauthorized }}
                />
              </>
            ) : (
              <MaintenanceResult job={detail} />
            ))}
          {detail?.id === selected &&
            detail.operation === "preview-missing" &&
            detail.status === "succeeded" && (
              <Button
                className="mt-4"
                disabled={
                  !token ||
                  !!connectionError ||
                  submitting ||
                  active ||
                  detail.result?.missingGuard.blocked !== false
                }
                onClick={() =>
                  setConfirmation({ operation: "sync", previewId: detail.id, confirmed: true })
                }
              >
                确认此预览并同步
              </Button>
            )}
        </Panel>
      )}
      {token && (
        <details open={active || !!selected || undefined} className="maintenance-tools">
          <summary>
            任务记录 · {jobs.length}
            {active ? " · 运行中" : ""}
          </summary>
          <Panel
            title="最近任务"
            action={
              <Choice
                label="任务状态"
                value={filter}
                onChange={setFilter}
                options={{
                  all: "全部状态",
                  active: "进行中",
                  succeeded: "已完成",
                  partial: "部分完成",
                  failed: "失败 / 中断",
                }}
              />
            }
            note="保留最近 20 条记录，服务重启后清空，任务不会自动重放。"
          >
            <Table className="maintenance-history">
              <TableHeader>
                <TableRow>
                  <TableHead>操作</TableHead>
                  <TableHead>开始时间</TableHead>
                  <TableHead>耗时</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>结果</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((job) => (
                  <TableRow className="maintenance-row" key={job.id}>
                    <TableCell>{labels[job.operation]}</TableCell>
                    <TableCell>{new Date(job.startedAt).toLocaleString()}</TableCell>
                    <TableCell>
                      <span className="xl:hidden">耗时 </span>
                      {duration(job, now)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-sm">
                        {statusLabels[displayStatus(job)]}
                      </Badge>
                      {job.stage && job.stage !== "starting" && (
                        <span className="ml-2">{stages[job.stage] ?? job.stage}</span>
                      )}
                      {job.counts && (
                        <span className="muted block">
                          成功 {job.counts.succeeded} 本 · 失败 {job.counts.failed} 本
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelected(job.id);
                          setDetail(null);
                          setDetailError("");
                          setDetailAttempt((value) => value + 1);
                        }}
                      >
                        查看
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!visible.length && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                      {!updated
                        ? "连接后查看任务记录"
                        : jobs.length
                          ? "没有符合筛选条件的任务"
                          : "暂无任务"}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Panel>
        </details>
      )}
      <Dialog
        open={!!confirmation}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              确认{confirmation ? labels[confirmation.operation] : "维护操作"}
            </DialogTitle>
            <DialogDescription>
              此操作会更新数据库。关闭页面不会取消任务，失败时已提交的更新不会自动回滚。
            </DialogDescription>
          </DialogHeader>
          {confirmation?.operation === "apply-review" && detail?.operation === "review" && (
            <p className="break-all">
              仅更新关联和索引，不移动原件。{detail.result?.note} · 漫画 ID{" "}
              {detail.result?.scope.kind === "rename"
                ? detail.result.scope.id
                : detail.result?.scope.ids.join("、")}
            </p>
          )}
          {confirmation?.operation === "sync" && (
            <p className="break-all">
              使用预览 {confirmation.previewId}
              。执行前会重新核对候选；候选变化或超过数量保护时拒绝执行。
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmation(null)}>
              取消
            </Button>
            <Button
              disabled={disabled}
              onClick={() => {
                if (confirmation) {
                  const input = confirmation;
                  setConfirmation(null);
                  void submit(input);
                }
              }}
            >
              确认执行
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
