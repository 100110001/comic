import { apiFetch } from "@/lib/api-fetch";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Choice, Panel } from "@/components/workbench";
import { ENDPOINTS, endpointGroups } from "@/lib/endpoints";
import { bytes } from "@/lib/monitor";

interface RequestDraft {
  url: string;
  method: string;
  body?: string;
  headers: Headers;
}
interface Result {
  request: string;
  status: string;
  elapsed: number;
  size?: number;
  text: string;
  failed: boolean;
  headers?: string;
}
const risks =
  "此请求可能修改数据或触发操作。阅读进度会覆盖原位置；打开目录会在后端电脑打开文件夹。";

export function ApiDebugPage() {
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("all");
  const [selected, setSelected] = useState<number | null>(0);
  const [url, setUrl] = useState(location.origin + ENDPOINTS[0].url);
  const [method, setMethod] = useState("GET");
  const [headers, setHeaders] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<RequestDraft | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [copy, setCopy] = useState("");
  const active = useRef<AbortController | null>(null);
  const sendButton = useRef<HTMLButtonElement>(null);
  useEffect(
    () => () => {
      active.current?.abort("unmount");
      active.current = null;
    },
    [],
  );
  const hint =
    selected === null
      ? "默认连接当前后端，支持完整 URL 或相对路径；请核对地址与请求体。"
      : (ENDPOINTS[selected].hint ?? "示例 ID 请替换为真实值；选择接口只填表，不会发送。");
  const locked = busy || pending !== null;
  async function send(draft: RequestDraft) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setPending(null);
    setResult(null);
    setCopy("");
    setError("");
    const request = `${draft.method} ${draft.url}`;
    const started = performance.now();
    const timer = setTimeout(() => controller.abort("timeout"), 30000);
    let status = "请求失败",
      size: number | undefined;
    try {
      const response = await apiFetch(draft.url, {
        method: draft.method,
        body: draft.body,
        headers: draft.headers,
        redirect: headers.trim() ? "error" : "follow",
        signal: controller.signal,
        cache: "no-store",
      });
      status = `${response.status} ${response.statusText}`.trim();
      const blob = await response.blob();
      size = blob.size;
      const type = (response.headers.get("Content-Type") ?? "").toLowerCase();
      let text: string;
      if (type.startsWith("image/") || type.includes("application/octet-stream"))
        text = `二进制响应 · ${type}\n大小：${bytes(size)}`;
      else {
        text = await blob.text();
        try {
          text = JSON.stringify(JSON.parse(text), null, 2);
        } catch {
          /* 非 JSON 正文原样以文本展示。 */
        }
      }
      if (controller.signal.aborted) throw Error("已取消");
      setResult({
        request,
        status,
        elapsed: performance.now() - started,
        size,
        text,
        headers: Array.from(response.headers, ([key, value]) => key + ": " + value).join("\n"),
        failed: !response.ok,
      });
    } catch {
      if (controller.signal.reason !== "unmount") {
        const message =
          controller.signal.reason === "timeout"
            ? "请求超过 30 秒（包括读取正文），已停止等待。"
            : controller.signal.aborted
              ? "已取消等待；后端已接受的操作可能仍会执行。"
              : "无法获取响应，请检查地址、后端连接和跨域设置。";
        setResult({
          request,
          status:
            status === "请求失败"
              ? controller.signal.reason === "timeout"
                ? "请求超时"
                : controller.signal.aborted
                  ? "已取消"
                  : status
              : status,
          elapsed: performance.now() - started,
          size,
          text: message,
          failed: true,
        });
      }
    } finally {
      clearTimeout(timer);
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || active.current) return;
    let serialized: string | undefined;
    if (method !== "GET" && body.trim()) {
      try {
        serialized = JSON.stringify(JSON.parse(body));
      } catch {
        setError("JSON 格式不正确，请检查引号、逗号和括号；请求尚未发送。");
        return;
      }
    }
    try {
      const parsed = new URL(url.trim(), location.origin);
      if (!["http:", "https:"].includes(parsed.protocol)) throw Error();
    } catch {
      setError("请输入有效的 HTTP 或 HTTPS 地址。");
      return;
    }
    const requestHeaders = new Headers();
    try {
      if (headers.trim() && new URL(url.trim(), location.origin).origin !== location.origin)
        throw Error();
      for (const line of headers.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const at = line.indexOf(":");
        if (at < 1) throw Error();
        const key = line.slice(0, at).trim();
        if (
          !/^(accept|accept-language|if-none-match|if-modified-since|range|x-request-id)$/i.test(
            key,
          )
        )
          throw Error();
        requestHeaders.append(key, line.slice(at + 1).trim());
      }
    } catch {
      setError(
        "仅同源请求允许附加 Accept、Accept-Language、If-None-Match、If-Modified-Since、Range 或 X-Request-ID。",
      );
      return;
    }
    if (serialized !== undefined) requestHeaders.set("Content-Type", "application/json");
    const draft = { url: url.trim(), method, body: serialized, headers: requestHeaders };
    setError("");
    if (method === "GET") void send(draft);
    else setPending(draft);
  }
  const filtered = ENDPOINTS.map((entry, index) => ({ entry, index })).filter(
    ({ entry }) =>
      (group === "all" || entry.group === group) &&
      `${entry.label} ${entry.url} ${entry.method}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="debug-grid">
      <Panel title="接口目录" action={<span className="muted">{filtered.length} 个接口</span>}>
        <div className="mb-3">
          <Choice
            label="接口分类"
            value={group}
            onChange={setGroup}
            options={endpointGroups}
            disabled={locked}
          />
        </div>
        <Input
          type="search"
          aria-label="搜索接口"
          placeholder="搜索名称、路径或方法"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          disabled={locked}
        />
        <div className="endpoint-list">
          {filtered.length ? (
            filtered.map(({ entry, index }) => (
              <Button
                key={index}
                variant={selected === index ? "secondary" : "ghost"}
                className="endpoint-button"
                disabled={locked}
                aria-pressed={selected === index}
                onClick={() => {
                  setSelected(index);
                  setHeaders("");
                  setUrl(location.origin + entry.url);
                  setMethod(entry.method);
                  setBody(entry.body ? JSON.stringify(entry.body, null, 2) : "");
                  setError("");
                }}
              >
                <Badge variant="outline" className="text-sm shrink-0">
                  {entry.method}
                </Badge>
                <span className="min-w-0">
                  <strong className="block">{entry.label}</strong>
                  <code className="block break-all text-sm font-normal text-muted-foreground">
                    {entry.url}
                  </code>
                </span>
              </Button>
            ))
          ) : (
            <p className="empty">没有匹配的接口，试试其他关键词。</p>
          )}
        </div>
      </Panel>
      <div className="space-y-4 min-w-0">
        <Panel title="请求配置">
          <form onSubmit={submit} className="space-y-4">
            <div className="flex flex-wrap gap-3">
              <Choice
                label="请求方法"
                value={method}
                onChange={(v) => {
                  setMethod(v);
                  setSelected(null);
                  setError("");
                }}
                options={{ GET: "GET", POST: "POST", PUT: "PUT", DELETE: "DELETE" }}
                disabled={locked}
              />
              <div className="flex-1 min-w-[180px]">
                <Input
                  aria-label="请求地址"
                  required
                  value={url}
                  disabled={locked}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    setSelected(null);
                  }}
                />
              </div>
              <Button
                ref={sendButton}
                type="submit"
                disabled={locked}
                variant={method === "DELETE" ? "destructive" : "default"}
              >
                {busy ? "请求中…" : method === "DELETE" ? "发送删除请求" : "发送请求"}
              </Button>
              {busy && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => active.current?.abort("cancel")}
                >
                  取消等待
                </Button>
              )}
            </div>
            <details>
              <summary>查询参数与请求头</summary>
              <div className="grid gap-2 mt-2">
                <Label htmlFor="query">查询参数</Label>
                <Input
                  id="query"
                  disabled={locked}
                  placeholder="key=value&..."
                  value={url.split("#")[0].split("?").slice(1).join("?")}
                  onChange={(e) => {
                    const value = e.target.value.replace(/^\?/, "");
                    setUrl(url.split(/[?#]/)[0] + (value ? "?" + value : ""));
                    setSelected(null);
                  }}
                />
                <Label htmlFor="headers">附加请求头（每行一个，仅同源）</Label>
                <Textarea
                  id="headers"
                  autoComplete="off"
                  disabled={locked}
                  value={headers}
                  onChange={(e) => setHeaders(e.target.value)}
                  placeholder="Accept: application/json"
                />
              </div>
            </details>
            <p className="muted">{hint}</p>
            {method !== "GET" && (
              <div className="space-y-2">
                <div className="tool-row">
                  <Label htmlFor="request-body">JSON 请求体</Label>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={locked || !body.trim()}
                    onClick={() => {
                      try {
                        setBody(JSON.stringify(JSON.parse(body), null, 2));
                        setError("");
                      } catch {
                        setError("JSON 格式不正确，请检查引号、逗号和括号。");
                      }
                    }}
                  >
                    格式化 JSON
                  </Button>
                </div>
                <Textarea
                  id="request-body"
                  className="min-h-44 font-mono"
                  value={body}
                  disabled={locked}
                  onChange={(e) => {
                    setBody(e.target.value);
                    setError("");
                  }}
                  spellCheck={false}
                />
              </div>
            )}
            <output className="block text-sm text-destructive empty:hidden">{error}</output>
          </form>
        </Panel>
        {(busy || result) && (
          <Panel
            title="响应结果"
            note="耗时包括正文读取，大小按实际响应字节计算；内容仅作为文本展示。"
          >
            <div className="flex flex-wrap items-center gap-4 mb-4">
              <Badge className="text-sm" variant={result?.failed ? "destructive" : "secondary"}>
                {busy ? "请求中" : (result?.status ?? "尚未发送")}
              </Badge>
              <span className="text-sm">{result ? `${Math.round(result.elapsed)} ms` : "—"}</span>
              <span className="text-sm">
                {result?.size === undefined ? "—" : bytes(result.size)}
              </span>
              <Button
                variant="outline"
                disabled={busy || !result?.text}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(result?.text ?? "");
                    setCopy("已复制");
                  } catch {
                    setCopy("复制不可用，请选中响应内容复制。");
                  }
                }}
              >
                复制响应
              </Button>
              <output className="muted">{copy}</output>
            </div>
            {result && <p className="muted break-all mb-2">{result.request}</p>}
            <Textarea
              readOnly
              className="response-body min-h-64"
              aria-label="响应正文"
              value={
                busy
                  ? "正在等待后端响应…"
                  : result
                    ? result.text || "响应内容为空。"
                    : "选择接口并发送后，在此查看结果。"
              }
            />
            {result?.headers && (
              <details>
                <summary>响应头</summary>
                <pre className="mt-2 whitespace-pre-wrap break-all text-sm">{result.headers}</pre>
              </details>
            )}
          </Panel>
        )}
      </div>
      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            sendButton.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>确认发送 {pending?.method} 请求？</DialogTitle>
            <DialogDescription className="break-all">{pending?.url}</DialogDescription>
          </DialogHeader>
          <p className="text-sm">{hint}</p>
          <p className="text-sm text-muted-foreground">{risks}</p>
          {pending?.body && <pre className="response-body max-h-48">{pending.body}</pre>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>
              取消
            </Button>
            <Button
              variant={pending?.method === "DELETE" ? "destructive" : "default"}
              onClick={() => {
                if (pending) void send(pending);
              }}
            >
              确认发送
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
