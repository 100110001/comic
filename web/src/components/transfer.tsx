import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, Link } from "react-router-dom";
import type { TransferJob, ChapterBackup, WorkCommand } from "../../types";
import {
  type LocalBook,
  type Attached,
  CredentialError,
  problem,
  request,
  upload,
  bytes,
} from "@/lib/browser-import";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const live = (j: TransferJob) => !["cancelled", "completed", "failed"].includes(j.status);
const value = (job: TransferJob) => (job.uploaded < job.bytes ? job.uploaded : job.verified);
function useTransfers() {
  const [books, setBooks] = useState<LocalBook[]>([]);
  const [sources, setSources] = useState(new Map<string, Attached>());
  const [jobs, setJobs] = useState<TransferJob[]>([]);
  const [backups, setBackups] = useState<ChapterBackup[]>([]);
  const [halted, setHalted] = useState(false);
  const [token, setToken] = useState("");
  const [rev, bump] = useState(0);
  const [error, setError] = useState("");
  const [auth, needAuth] = useState(false);
  const [connected, connect] = useState(false);
  const [busy, setBusy] = useState("");
  const [rate, setRate] = useState(0);
  const [uploadProblem, setUploadProblem] = useState("");
  const [blockedId, setBlocked] = useState("");
  const [move, setMove] = useState(false);
  const generation = useRef(0);
  const lock = useRef(false);
  const sending = jobs.some((j) => j.status === "upload" && sources.has(j.id));
  useEffect(() => {
    if (!sending) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sending]);
  const [attempt, wake] = useState(0);
  const location = useLocation();
  const visible = location.pathname === "/import";
  const polling = visible || jobs.some(live);
  function disconnect() {
    generation.current++;
    setToken("");
    needAuth(true);
    connect(false);
    setJobs([]);
    setBackups([]);
    setBooks([]);
    setSources(new Map());
    setBusy("");
    setUploadProblem("");
    setError("");
  }
  function fail(e: unknown) {
    if (e instanceof CredentialError) disconnect();
    if (!(e instanceof DOMException && e.name === "AbortError")) setError(problem(e));
  }
  useEffect(() => {
    if (!polling || auth) return;
    let disposed = false,
      reading = false;
    const abort = new AbortController();
    async function refresh() {
      if (reading || disposed) return;
      reading = true;
      const g = generation.current;
      try {
        const result = await request(
          token,
          { action: "state" },
          AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
        );
        if (disposed || g !== generation.current) return;
        setJobs((list) =>
          (result.jobs ?? []).map((job) => {
            const existing = list.find((j) => j.id === job.id);
            return job.status === "upload" && existing && existing.received > job.received
              ? existing
              : job;
          }),
        );
        setBackups(result.backups ?? []);
        setHalted(!!result.halted);
        connect(true);
      } catch (e) {
        if (!disposed && generation.current === g) {
          connect(false);
          fail(e);
        }
      } finally {
        reading = false;
      }
    }
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden || sending) void refresh();
    }, 1200);
    return () => {
      disposed = true;
      abort.abort();
      clearInterval(timer);
    };
  }, [polling, auth, token, rev, sending]);
  async function command(cmd: WorkCommand) {
    const result = await request(token, cmd);
    generation.current++;
    bump((x) => x + 1);
    return result;
  }
  function bind(id: string, source: Attached) {
    setSources((prev) => new Map(prev).set(id, source));
    setUploadProblem("");
  }
  const first = jobs.filter(live);
  const pending = first[0]?.status === "running" ? first[1] : first[0];
  const blocked = !!uploadProblem && blockedId === pending?.id && pending.status === "upload";
  const next = pending?.status === "upload" && sources.has(pending.id) ? pending : undefined;
  const nextId = next?.id;
  const received = next?.received;
  const fromIndex = useRef(0);
  useEffect(() => {
    fromIndex.current = received ?? 0;
  }, [received]);
  const input = nextId ? sources.get(nextId) : undefined;
  useEffect(() => {
    if (!connected || halted || !input || !nextId || blocked) return;
    if (lock.current) {
      const timer = setTimeout(() => wake((x) => x + 1), 200);
      return () => clearTimeout(timer);
    }
    lock.current = true;
    const start = performance.now();
    let stopped = false;
    async function send(id: string, from: number, source: Attached) {
      try {
        let total = 0;
        for (let i = from; i < source.handles.length && !stopped; i++) {
          const f = await source.handles[i].getFile();
          if (stopped) return;
          const job = await upload(token, id, i, f);
          if (stopped) return;
          total += f.size;
          const elapsed = performance.now() - start;
          setRate(elapsed > 500 ? (total * 1000) / elapsed : 0);
          setJobs((list) => list.map((j) => (j.id === id && j.status === "upload" ? job : j)));
          if (job.status !== "upload") break;
        }
      } catch (e) {
        if (!stopped) {
          if (e instanceof CredentialError) disconnect();
          else {
            setBlocked(id);
            setUploadProblem(problem(e));
          }
        }
      } finally {
        lock.current = false;
        bump((x) => x + 1);
      }
    }
    void send(nextId, fromIndex.current, input);
    return () => {
      stopped = true;
    };
  }, [connected, halted, input, nextId, token, blocked, attempt]);
  return {
    books,
    setBooks,
    connected,
    jobs,
    backups,
    token,
    halted,
    busy,
    setBusy,
    sources,
    bind,
    fail,
    error,
    setError,
    auth,
    disconnect,
    command,
    rate,
    move,
    setMove,
    uploadProblem: blocked ? uploadProblem : "",
    retry: () => setUploadProblem(""),
    login: (v: string) => {
      setToken(v);
      needAuth(false);
      setError("");
      bump((x) => x + 1);
    },
  };
}
const Context = createContext<ReturnType<typeof useTransfers> | null>(null);
export function TransferProvider({ children }: { children: ReactNode }) {
  const state = useTransfers();
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export function useQueue() {
  return useContext(Context)!;
}
export function TransferShell({ children }: { children: ReactNode }) {
  const q = useQueue();
  const [credential, setCredential] = useState("");
  const { hash } = useLocation();
  useEffect(() => {
    if (!q.connected || !["#tasks", "#backups"].includes(hash)) return;
    const panel = document.getElementById(hash.slice(1));
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: "nearest" });
  }, [hash, q.connected]);
  return (
    <div className="transfer-shell">
      {q.auth ? (
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            q.login(credential.trim());
            setCredential("");
          }}
        >
          <Input
            className="max-w-md"
            aria-label="维护凭据"
            placeholder="维护凭据，仅本次工作台会话有效"
            type="password"
            autoComplete="off"
            value={credential}
            onChange={(e) => setCredential(e.target.value)}
          />
          <Button disabled={!credential.trim()}>连接</Button>
        </form>
      ) : !q.connected ? (
        <div className="tool-row">
          正在连接导入服务…
          <Button variant="outline" onClick={q.disconnect}>
            输入凭据
          </Button>
        </div>
      ) : null}
      {q.error && (
        <div role="alert" className="tool-row text-destructive">
          {q.error}
          <Button variant="outline" onClick={() => q.setError("")}>
            关闭提示
          </Button>
        </div>
      )}
      {q.halted && (
        <p role="alert" className="text-destructive">
          队列已暂停，请核对存储和任务状态，再从任务记录继续。
        </p>
      )}
      {q.uploadProblem && (
        <div role="alert" className="tool-row text-destructive">
          {q.uploadProblem}
          <Button variant="outline" onClick={q.retry}>
            重新检查上传
          </Button>
        </div>
      )}
      {q.connected && children}
      {q.token && (
        <Button
          className="self-start"
          variant="ghost"
          onClick={() => {
            if (
              !q.jobs.some(live) ||
              window.confirm("断开将停止浏览器上传并释放目录授权，已上传任务继续执行。")
            )
              q.disconnect();
          }}
        >
          断开导入工作台
        </Button>
      )}
    </div>
  );
}
export function Meter({
  label,
  current,
  total,
}: {
  label: string;
  current: number;
  total: number;
}) {
  const percent = total ? Math.floor((current * 100) / total) : 0;
  return (
    <div className="min-w-0 space-y-1">
      <div className="tool-row text-sm">
        <span>{label}</span>
        <span className="muted">
          {bytes(current)} / {bytes(total)} · {percent}%
        </span>
      </div>
      <progress className="transfer-meter" value={current} max={total || 1} aria-label={label} />
    </div>
  );
}
export function QueueLink() {
  const list = useQueue().jobs.filter(live);
  const job = list[0];
  return job ? (
    <Link className="mt-3 block break-all rounded-lg bg-secondary p-3 text-sm" to="/import#tasks">
      {job.message} · {list.length} 本
      <progress
        className="transfer-meter mt-2"
        aria-label={job.name}
        value={value(job)}
        max={job.bytes}
      />
    </Link>
  ) : null;
}
