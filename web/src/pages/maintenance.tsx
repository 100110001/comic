import { useEffect, useState } from "react";
import { Panel } from "@/components/workbench";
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
const labels = {
  "preview-missing": "缺失预览",
  "preview-organize": "整理预览",
  sync: "同步漫画",
  "fix-chapter-order": "章节排序修复",
};
const states = {
  running: "执行中",
  finalizing: "缓存收尾中",
  succeeded: "已完成",
  failed: "失败",
  interrupted: "已中断",
};
const stages: Record<string, string> = {
  starting: "启动",
  validate: "参数校验",
  connect: "连接数据库",
  lock: "获取维护锁",
  scan: "扫描",
  "missing-check": "复核缺失候选",
  import: "导入",
  "mark-missing": "标记缺失",
  save: "保存",
  cache: "子进程缓存处理",
  close: "关闭连接",
  repair: "修复排序",
  "main-cache": "主服务缓存收尾",
};
const endpoint = "/api/admin/maintenance/jobs";

function isJob(value: unknown): value is Job {
  if (!value || typeof value !== "object") return false;
  const job = value as Job;
  return (
    typeof job.id === "string" &&
    job.operation in labels &&
    job.status in states &&
    typeof job.startedAt === "string"
  );
}

async function request(
  url: string,
  token: string,
  signal: AbortSignal,
  operation?: MaintenanceInput,
) {
  const response = await fetch(url, {
    method: operation ? "POST" : "GET",
    cache: "no-store",
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(operation ? { "Content-Type": "application/json" } : {}),
    },
    ...(operation ? { body: JSON.stringify(operation) } : {}),
  });
  const body = await response.json();
  if (!response.ok || body.code !== 0)
    throw new Error(typeof body.message === "string" ? body.message : "任务请求失败");
  return body.data as unknown;
}

export function MaintenancePage() {
  const [input, setInput] = useState("");
  const [token, setToken] = useState("");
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
  const active = jobs.some(
    (job) => job.status === "running" || job.status === "finalizing" || job.terminationPending,
  );
  const selectedJob = jobs.find((job) => job.id === selected);

  useEffect(() => {
    if (!token) return;
    let stopped = false;
    let inFlight = false;
    let controller: AbortController | undefined;
    const refresh = async () => {
      if (inFlight || stopped) return;
      inFlight = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 10000);
      try {
        const data = await request(endpoint, token, controller.signal);
        if (!Array.isArray(data) || !data.every(isJob)) throw new Error("任务列表格式无效");
        if (!stopped) {
          setJobs(data);
          setUpdated(new Date().toLocaleTimeString());
          setConnectionError("");
        }
      } catch (cause) {
        if (!stopped)
          setConnectionError(cause instanceof Error ? cause.message : "任务列表读取失败");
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
  }, [token]);

  useEffect(() => {
    if (
      !selected ||
      !token ||
      selectedJob?.status === "running" ||
      selectedJob?.status === "finalizing"
    )
      return;
    let disposed = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort("timeout"), 10000);
    void request(`${endpoint}/${selected}`, token, controller.signal)
      .then((data) => {
        if (!isJob(data)) throw new Error("任务详情格式无效");
        if (!controller.signal.aborted && !disposed) {
          setDetail(data);
          setDetailError("");
        }
      })
      .catch((cause) => {
        if (!disposed)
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
  }, [selected, selectedJob?.status, selectedJob?.terminationPending, token, detailAttempt]);

  async function submit(operation: MaintenanceInput) {
    if (submitting || active || connectionError || !token || !updated) return;
    setSubmitting(true);
    setError("");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const data = await request(endpoint, token, controller.signal, operation);
      if (!isJob(data)) throw new Error("任务提交响应无效");
      setJobs((previous) => [data, ...previous.filter((job) => job.id !== data.id)].slice(0, 20));
      setSelected(data.id);
    } catch (cause) {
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

  return (
    <div className="space-y-6">
      <section className="maintenance-guide" aria-label="书库同步流程">
        <div>
          <span className="step-number">01</span>
          <h2>连接维护服务</h2>
          <p className="muted">输入凭据，确认任务状态。</p>
        </div>
        <div>
          <span className="step-number">02</span>
          <h2>预览缺失漫画</h2>
          <p className="muted">检查候选与数量保护结果。</p>
        </div>
        <div>
          <span className="step-number">03</span>
          <h2>确认并同步</h2>
          <p className="muted">从预览结果执行，等待缓存收尾。</p>
        </div>
      </section>
      <output className="workflow-status">
        <strong>
          {!token
            ? "尚未连接"
            : connectionError
              ? "连接异常"
              : !updated
                ? "正在连接"
                : submitting
                  ? "正在提交任务"
                  : active
                    ? "维护任务进行中"
                    : "可以开始预览"}
        </strong>
        <span className="muted">
          {!token
            ? "连接后开放维护操作，凭据不会保存到浏览器。"
            : connectionError
              ? "列表可能已过时，请等待连接恢复后再操作。"
              : !updated
                ? "正在读取任务列表，请稍候。"
                : submitting
                  ? "正在等待服务端确认，请勿重复提交。"
                  : active
                    ? "运行、缓存收尾或待终止期间不能启动新任务。"
                    : "同步入口位于成功的缺失预览结果中。"}
        </span>
      </output>
      <Panel
        title="维护连接"
        note="同步和排序修复会更新数据库，执行前需确认。凭据只保存在当前页面内存中，离开页面需重新输入。"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1 space-y-2">
            <Label htmlFor="maintenance-token">维护凭据</Label>
            <Input
              id="maintenance-token"
              type="password"
              autoComplete="off"
              value={input}
              disabled={!!token}
              onChange={(event) => setInput(event.target.value)}
              placeholder="服务端 MAINTENANCE_TOKEN"
            />
          </div>
          {token ? (
            <Button
              variant="outline"
              disabled={submitting}
              onClick={() => {
                setToken("");
                setInput("");
                setJobs([]);
                setDetail(null);
                setSelected("");
                setUpdated("");
                setConfirmation(null);
              }}
            >
              断开
            </Button>
          ) : (
            <Button disabled={input.trim().length < 32} onClick={() => setToken(input.trim())}>
              连接
            </Button>
          )}
        </div>
        <p className="muted mt-3">
          {updated ? `最近刷新：${updated}` : "服务端未配置维护凭据时，接口默认关闭。"}
        </p>
        {(error || connectionError) && (
          <p role="alert" className="mt-3 text-destructive">
            {error || connectionError}
          </p>
        )}
      </Panel>
      <Panel
        title="只读预览"
        note="一次运行一个任务；关闭页面不会取消任务。整理预览只是当前目录的建议，不是执行授权或可直接执行的计划。"
      >
        <div className="flex flex-wrap gap-3">
          <Button
            disabled={!token || !updated || !!connectionError || submitting || active}
            onClick={() => void submit({ operation: "preview-missing" })}
          >
            预览缺失漫画
          </Button>
          <Button
            variant="outline"
            disabled={!token || !updated || !!connectionError || submitting || active}
            onClick={() => void submit({ operation: "preview-organize" })}
          >
            预览目录整理
          </Button>
        </div>
        <p className="muted mt-3">
          同步需先完成缺失预览，再从结果中确认。确认不能绕过10本或20%的数量保护。目录整理仍只提供预览。
        </p>
      </Panel>
      <Panel title="章节排序修复" note="按现有规则重算章节顺序，更新数据库；不移动原文件。">
        <Button
          variant="outline"
          disabled={!token || !updated || !!connectionError || submitting || active}
          onClick={() => setConfirmation({ operation: "fix-chapter-order", confirmed: true })}
        >
          修复章节排序
        </Button>
      </Panel>
      <Panel
        title="任务记录"
        note="最多显示当前服务进程的20条记录；服务重启后清空，任务不会自动重放。"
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
            {jobs.map((job) => (
              <TableRow key={job.id}>
                <TableCell>{labels[job.operation]}</TableCell>
                <TableCell>{new Date(job.startedAt).toLocaleString()}</TableCell>
                <TableCell>
                  <Badge variant="secondary">{states[job.status]}</Badge>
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
            {!jobs.length && (
              <TableRow>
                <TableCell colSpan={4}>暂无任务</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Panel>
      {selected && (
        <Panel title={selectedJob ? `${labels[selectedJob.operation]}结果` : "任务结果"}>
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
                  disabled: "已停用，读取绕过缓存；修复 Redis 后重启后端",
                }[selectedJob.mainCache]
              }
            </p>
          )}
          {detail?.id === selected && detail?.message && (
            <p role="alert" className="mt-3">
              {detail.message}
            </p>
          )}
          {detail?.id === selected && detail?.result && <PreviewResult job={detail} />}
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
              disabled={!token || !updated || !!connectionError || submitting || active}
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

function PreviewResult({ job }: { job: Job }) {
  if (!job.result) return null;
  if (job.operation === "sync")
    return (
      <div className="mt-4 space-y-3">
        <p>
          同步状态：{job.result.status === "success" ? "成功" : "失败"}；最后阶段：
          {stages[job.result.stage]}。
        </p>
        <p>
          数据库：{job.result.database}；子进程缓存：{job.result.cache}；扫描漫画：
          {job.result.scannedComics ?? "未完成"}；耗时：{job.result.durationMs} ms。
        </p>
        <p className="muted">失败时已提交的更新不会自动回滚，主服务缓存状态单独显示。</p>
      </div>
    );
  if (job.operation === "fix-chapter-order")
    return (
      <div className="mt-4 space-y-3">
        <p>
          修复封面的漫画：{job.result.comicsFixed}；修复章节：{job.result.chaptersFixed}。
        </p>
        <p>数据库已完成；子进程缓存：{job.result.cache}。</p>
      </div>
    );
  const actions = {
    move: "上移",
    "remove-empty-directory": "移除空目录",
    "group-images": "归入章节",
    conflict: "同名冲突",
    skip: "已有章节，跳过",
    error: "目录检查失败",
  };
  const rows =
    job.operation === "preview-missing"
      ? job.result.candidates.map((row) => ({
          first: row.title,
          second: `${row.author ?? "未知"} / ${row.id}`,
        }))
      : job.result.items.map((row) => ({
          first: `${actions[row.action]}：${row.source}`,
          second: `${row.target ?? "—"}${row.count ? `（${row.count}张）` : ""}`,
        }));
  return (
    <div className="mt-4 space-y-3">
      {job.operation === "preview-missing" ? (
        <>
          <p>
            扫描漫画：{job.result.scannedComics}，新增缺失候选：{job.result.candidateCount}。
          </p>
          <p>
            {job.result.missingGuard.blocked
              ? "数量保护已阻止标记，请先检查漫画库挂载和目录完整性。"
              : "数量未超过保护阈值；这不代表扫描一定完整。"}
          </p>
          <p className="muted break-all">候选校验码：{job.result.confirmation}</p>
        </>
      ) : (
        <p>
          检查目录：{job.result.directories}，冲突或错误：{job.result.issues}，建议项：
          {job.result.totalItems}。
        </p>
      )}
      <p className="muted">
        {job.result.truncated ? "结果仅展示前200项，未展示内容仍计入总数。" : "已展示全部候选项。"}
        名称和路径可能缩短显示。
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{job.operation === "preview-missing" ? "漫画" : "建议"}</TableHead>
            <TableHead>{job.operation === "preview-missing" ? "作者 / ID" : "目标"}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={index}>
              <TableCell className="break-all">{row.first}</TableCell>
              <TableCell className="break-all">{row.second}</TableCell>
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={2}>没有候选项</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
