import { useEffect, useState } from "react";
import { Panel } from "@/components/workbench";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Operation = "preview-missing" | "preview-organize";
interface Job {
  id: string;
  operation: Operation;
  status: "running" | "succeeded" | "failed" | "interrupted";
  startedAt: string;
  message?: string;
  result?: Record<string, unknown>;
  terminationPending?: boolean;
}
const labels = { "preview-missing": "缺失预览", "preview-organize": "整理预览" };
const states = { running: "执行中", succeeded: "已完成", failed: "失败", interrupted: "已中断" };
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

async function request(url: string, token: string, signal: AbortSignal, operation?: Operation) {
  const response = await fetch(url, {
    method: operation ? "POST" : "GET",
    cache: "no-store",
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(operation ? { "Content-Type": "application/json" } : {}),
    },
    ...(operation ? { body: JSON.stringify({ operation }) } : {}),
  });
  const body = await response.json();
  if (!response.ok || body.code !== 0)
    throw new Error(typeof body.message === "string" ? body.message : "任务请求失败");
  return body.data as unknown;
}

export function MaintenancePage() {
  const [input, setInput] = useState("");
  const [token, setToken] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<Job | null>(null);
  const [detailError, setDetailError] = useState("");
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [error, setError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [updated, setUpdated] = useState("");
  const active = jobs.some((job) => job.status === "running" || job.terminationPending);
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
    if (!selected || !token || selectedJob?.status === "running") return;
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

  async function submit(operation: Operation) {
    if (submitting || active) return;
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
      <Panel
        title="维护连接"
        note="仅预览，不移动文件或修改数据库。凭据只保存在当前页面内存中，离开页面需重新输入。"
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
            disabled={!token || !updated || submitting || active}
            onClick={() => void submit("preview-missing")}
          >
            预览缺失漫画
          </Button>
          <Button
            variant="outline"
            disabled={!token || !updated || submitting || active}
            onClick={() => void submit("preview-organize")}
          >
            预览目录整理
          </Button>
        </div>
        <p className="muted mt-3">
          同步、章节排序修复及实际整理尚未开放。缺失确认码不能绕过10本或20%的数量保护。
        </p>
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
              已请求终止，尚未确认预览进程退出；暂不能启动新任务。
            </p>
          )}
          {selectedJob?.status === "running" && (
            <p className="mt-3">正在扫描并生成预览，请稍候。</p>
          )}
          {detail?.id === selected && detail?.message && (
            <p role="alert" className="mt-3">
              {detail.message}
            </p>
          )}
          {detail?.id === selected && detail?.result && <PreviewResult job={detail} />}
        </Panel>
      )}
    </div>
  );
}

function PreviewResult({ job }: { job: Job }) {
  const result = job.result!;
  const rows = (job.operation === "preview-missing" ? result.candidates : result.items) as
    | Record<string, unknown>[]
    | undefined;
  const guard = result.missingGuard as { blocked?: boolean } | undefined;
  const actions: Record<string, string> = {
    move: "上移",
    "remove-empty-directory": "移除空目录",
    "group-images": "归入章节",
    conflict: "同名冲突",
    skip: "已有章节，跳过",
    error: "目录检查失败",
  };
  return (
    <div className="mt-4 space-y-3">
      {job.operation === "preview-missing" ? (
        <>
          <p>
            扫描漫画：{String(result.scannedComics)}，新增缺失候选：{String(result.candidateCount)}
            。
          </p>
          <p>
            {guard?.blocked
              ? "数量保护已阻止标记，请先检查漫画库挂载和目录完整性。"
              : "数量未超过保护阈值；这不代表扫描一定完整。"}
          </p>
          <p className="muted break-all">候选校验码：{String(result.confirmation)}</p>
        </>
      ) : (
        <p>
          检查目录：{String(result.directories)}，冲突或错误：{String(result.issues)}，建议项：
          {String(result.totalItems)}。
        </p>
      )}
      <p className="muted">
        {result.truncated ? "结果仅展示前200项，未展示的内容仍计入总数。" : "已展示全部候选项。"}{" "}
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
          {(rows ?? []).map((row, index) => (
            <TableRow key={index}>
              <TableCell className="break-all">
                {job.operation === "preview-missing"
                  ? String(row.title)
                  : `${actions[String(row.action)] ?? "检查"}：${String(row.source)}`}
              </TableCell>
              <TableCell className="break-all">
                {job.operation === "preview-missing"
                  ? `${String(row.author ?? "未知")} / ${String(row.id)}`
                  : `${String(row.target ?? "—")}${row.count ? `（${String(row.count)}张）` : ""}`}
              </TableCell>
            </TableRow>
          ))}
          {!rows?.length && (
            <TableRow>
              <TableCell colSpan={2}>没有候选项</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
