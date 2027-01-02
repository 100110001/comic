import {
  ImportPanel,
  ImportPreviewList,
  ImportedBooks,
  useImportPreference,
  formatBytes,
} from "@/components/comic-import";
import { MaintenanceResult } from "@/components/maintenance-result";
import {
  labels,
  states,
  stages,
  listJobs,
  getJob,
  submitJob,
  pickDirectory,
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
  const preference = useImportPreference();
  const { rememberScan } = preference;
  const pendingScan = useRef("");
  const [input, setInput] = useState("");
  const [admin, setAdmin] = useState("");
  const [local, setLocal] = useState<Awaited<ReturnType<typeof pickDirectory>>>(null);
  const token = local?.session ?? admin;
  const picker = useRef<AbortController | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickMessage, setPickMessage] = useState("");
  useEffect(() => () => picker.current?.abort(), []);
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
  const visible = jobs.filter(
    (job) =>
      filter === "all" ||
      (isActive(job)
        ? filter === "active"
        : filter === "failed"
          ? job.status === "failed" || job.status === "interrupted"
          : job.status === filter),
  );
  const selectedJob = jobs.find((job) => job.id === selected);

  const resetConnection = useCallback(() => {
    revision.current++;
    pendingScan.current = "";
    setInput("");
    setJobs([]);
    setDetail(null);
    setSelected("");
    setUpdated("");
    setConfirmation(null);
    setConnectionError("");
    setError("");
    setDetailError("");
    setFilter("all");
    setPickMessage("");
    setLocal(null);
  }, []);

  const disconnectUnauthorized = useCallback(
    (cause: MaintenanceUnauthorized, isLocal: boolean) => {
      // 授权失效后不能再用旧任务的 running 状态禁用选择入口，也不能重放写入。
      resetConnection();
      setAdmin("");
      if (isLocal) {
        setPickMessage(
          "本机导入授权已失效，无法确认上次任务结果。请重新选择目录并扫描，核对已入库的漫画后再决定是否导入。",
        );
      } else {
        setError(cause.message + "。请核对维护凭据后重新连接。");
      }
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
          setJobs(data);
          setUpdated(new Date().toLocaleTimeString());
          setConnectionError("");
        }
      } catch (cause) {
        if (!stopped && started === revision.current) {
          if (cause instanceof MaintenanceUnauthorized) disconnectUnauthorized(cause, !!local);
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
  }, [token, local, disconnectUnauthorized]);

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
          if (
            data.id === pendingScan.current &&
            data.operation === "preview-import" &&
            data.status === "succeeded" &&
            data.result
          ) {
            pendingScan.current = "";
            rememberScan(data.result);
          }
          setDetail(data);
          setDetailError("");
        }
      })
      .catch((cause) => {
        if (disposed || started !== revision.current) return;
        if (cause instanceof MaintenanceUnauthorized) return disconnectUnauthorized(cause, !!local);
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
    rememberScan,
    local,
    disconnectUnauthorized,
  ]);

  async function submit(operation: MaintenanceInput, newSession?: string) {
    if (submitting || active || (!newSession && (picking || connectionError || !token || !updated)))
      return;
    setSubmitting(true);
    setError("");
    const started = revision.current;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const data = await submitJob(operation, newSession ?? token, controller.signal);
      if (started !== revision.current) return;
      pendingScan.current = operation.operation === "preview-import" ? data.id : "";
      // 提交前发出的轮询可能稍后才返回，不能覆盖刚创建的任务。
      revision.current++;
      if (newSession) setUpdated(new Date().toLocaleTimeString());
      setDetail(null);
      setDetailError("");
      setJobs((previous) => [data, ...previous.filter((job) => job.id !== data.id)].slice(0, 20));
      setSelected(data.id);
    } catch (cause) {
      if (started !== revision.current) return;
      if (cause instanceof MaintenanceUnauthorized)
        return disconnectUnauthorized(cause, !!newSession || !!local);
      setError(
        cause instanceof Error
          ? `${cause.message}；若提交超时，请先刷新列表确认，勿重复提交。`
          : "任务提交失败",
      );
    } finally {
      clearTimeout(timer);
      setSubmitting(false);
    }
  }

  async function choose() {
    if (picker.current || submitting || active) return;
    const controller = new AbortController();
    picker.current = controller;
    setPicking(true);
    setPickMessage("");
    const timeout = setTimeout(() => controller.abort("timeout"), 125000);
    try {
      const result = await pickDirectory(admin, controller.signal);
      if (controller.signal.aborted) return;
      if (!result) {
        setPickMessage("已取消选择，未扫描或导入。");
        return;
      }
      resetConnection();
      setLocal(result);
      await submit(
        { operation: "preview-import", mode: "browse", trail: [result.rootId], offset: 0 },
        result.session,
      );
    } catch (cause) {
      if (cause instanceof MaintenanceUnauthorized) return disconnectUnauthorized(cause, false);
      setPickMessage(
        controller.signal.aborted
          ? "选择超时，请重试。"
          : cause instanceof Error
            ? cause.message
            : "无法连接后端，请检查后端服务。",
      );
    } finally {
      clearTimeout(timeout);
      picker.current = null;
      setPicking(false);
    }
  }

  useEffect(() => {
    if (selected) {
      const panel = document.getElementById("job-result");
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: "start" });
    }
  }, [selected, detailAttempt]);
  const importDisabled = !token || !updated || !!connectionError || submitting || active || picking;
  const disabled = importDisabled || !!local;
  return (
    <div className="space-y-4">
      <Panel
        title="维护连接"
        action={
          <output className="muted">
            {!token
              ? "尚未连接"
              : connectionError
                ? "连接异常"
                : !updated
                  ? "正在连接"
                  : submitting
                    ? "正在提交"
                    : active
                      ? "维护任务进行中"
                      : local
                        ? "仅本机导入"
                        : "已连接"}
            {updated && " · 更新于 " + updated}
          </output>
        }
      >
        {token ? (
          <div className="tool-row">
            <p className="muted">
              {connectionError
                ? "列表可能已过时，请等待连接恢复。"
                : active
                  ? "运行、缓存收尾或待终止期间不能启动新任务。"
                  : local
                    ? "当前只允许导入所选目录。授权一小时内有效，刷新页面后请重新选择。"
                    : "凭据仅在当前页面有效，断开或离开页面后清除。"}
            </p>
            <Button
              variant="outline"
              disabled={submitting || picking}
              onClick={() => {
                resetConnection();
                if (!local) setAdmin("");
              }}
            >
              {local && admin ? "返回维护连接" : "断开"}
            </Button>
          </div>
        ) : (
          <form
            className="filters"
            onSubmit={(e) => {
              e.preventDefault();
              if (!picking && input.trim().length >= 32) {
                setPickMessage("");
                setError("");
                setAdmin(input.trim());
              }
            }}
          >
            <Label htmlFor="maintenance-token">维护凭据</Label>
            <Input
              id="maintenance-token"
              type="password"
              autoComplete="off"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="服务端 MAINTENANCE_TOKEN"
            />
            <Button type="submit" disabled={picking || input.trim().length < 32}>
              连接
            </Button>
          </form>
        )}
        {!token && (
          <p className="muted">
            本机未设置维护凭据时，可直接在下方选择目录导入。其他维护操作需要连接，凭据仅保存在当前页面。
          </p>
        )}
        {(error || connectionError) && (
          <p role="alert" className="mt-3 text-destructive">
            {error || connectionError}
          </p>
        )}
      </Panel>
      <ImportPanel
        preference={preference}
        disabled={importDisabled}
        submit={submit}
        pick={choose}
        picking={picking}
        busy={picking || submitting || active}
        message={pickMessage}
        rootId={local?.rootId}
        connected={!!token}
      />
      <Panel
        title="同步书库"
        action={
          <Button disabled={disabled} onClick={() => void submit({ operation: "preview-missing" })}>
            预览缺失漫画
          </Button>
        }
      >
        <p>先预览缺失漫画，再从结果中确认同步。仅接受「漫画 / original / 章节 / 图片」。</p>
        <p className="muted mt-2">
          同步和排序修复会更新数据库，关闭页面不会取消任务。同步受 10 本或 20% 的数量保护限制。
        </p>
        <details className="maintenance-tools">
          <summary>
            其他维护工具 <span className="muted">健康检查、目录整理预览、章节排序修复</span>
          </summary>
          <div className="tool-list">
            <div className="tool-row">
              <div>
                <h3>书库健康检查</h3>
                <p className="muted">只读比对磁盘与可见索引。不会移动文件或自动同步。</p>
              </div>
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() => void submit({ operation: "library-health" })}
              >
                检查书库
              </Button>
            </div>
            <div className="tool-row">
              <div>
                <h3>目录整理预览</h3>
                <p className="muted">查看迁入 original 的建议，不移动文件。</p>
              </div>
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() => void submit({ operation: "preview-organize" })}
              >
                预览目录整理
              </Button>
            </div>
            <div className="tool-row">
              <div>
                <h3>章节排序修复</h3>
                <p className="muted">按现有规则重算章节顺序，更新数据库；不移动原文件。</p>
              </div>
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() => setConfirmation({ operation: "fix-chapter-order", confirmed: true })}
              >
                修复章节排序
              </Button>
            </div>
          </div>
        </details>
      </Panel>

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
          {selectedJob?.status === "running" && (
            <p className="mt-3">
              正在执行：{stages[selectedJob.stage ?? "starting"] ?? "处理中"}。
            </p>
          )}
          {selectedJob?.status === "running" && selectedJob.progress && (
            <output>
              {selectedJob.progress.current > 0
                ? "第 " +
                  selectedJob.progress.current +
                  " / " +
                  selectedJob.progress.total +
                  " 本 · 已复制并校验 "
                : "正在复核所选 " + selectedJob.progress.total + " 本 "}
              {selectedJob.progress.totalBytes > 0 && (
                <>
                  {formatBytes(selectedJob.progress.bytes)} /{" "}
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
            </p>
          )}
          {detail?.id === selected && detail?.result && <MaintenanceResult job={detail} />}
          {detail?.id === selected &&
            detail.operation === "preview-import" &&
            detail.result &&
            detail.status === "succeeded" && (
              <ImportPreviewList
                key={detail.id}
                previewId={detail.id}
                data={detail.result}
                local={!!local}
                disabled={importDisabled}
                submit={submit}
                confirm={setConfirmation}
              />
            )}
          {detail?.id === selected && detail.operation === "import-selected" && detail.result && (
            <ImportedBooks data={detail.result} disabled={importDisabled} submit={submit} />
          )}
          {detail?.id === selected &&
            detail.operation === "import-selected" &&
            !detail.result &&
            !!detail.completedAt && (
              <p className="mt-3">
                请重新选择目录并扫描，已落盘的漫画可以补录。若任务中断，请先检查维护锁。
              </p>
            )}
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
      <Panel
        title="任务记录"
        action={
          <Choice
            label="任务状态"
            value={filter}
            onChange={setFilter}
            options={{
              all: "全部状态",
              active: "进行中",
              succeeded: "已完成",
              failed: "失败 / 中断",
            }}
          />
        }
        note="保留最近 20 条记录，服务重启后清空，任务不会自动重放。"
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>操作</TableHead>
              <TableHead>开始时间</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>结果</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((job) => (
              <TableRow key={job.id}>
                <TableCell>{labels[job.operation]}</TableCell>
                <TableCell>{new Date(job.startedAt).toLocaleString()}</TableCell>
                <TableCell>
                  <Badge variant="secondary" className="text-sm">
                    {states[job.status]}
                  </Badge>
                  {job.stage && <span className="ml-2">{stages[job.stage] ?? job.stage}</span>}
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
                <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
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
          {confirmation?.operation === "import-selected" && (
            <p>
              将选中的 {confirmation.selected.length}{" "}
              本漫画复制或补录到正式书库。保留下载原件，不覆盖同名文件，不标记其他漫画缺失。请确认下载已完成。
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
              disabled={confirmation?.operation === "import-selected" ? importDisabled : disabled}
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
