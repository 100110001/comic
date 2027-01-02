import { useEffect, useRef, useState } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { getJob, submitJob, states } from "@/lib/maintenance";

export function CacheControl({ readOnly }: { readOnly: boolean }) {
  const [open, show] = useState(false);
  const [token, setToken] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  function toggle(value: boolean) {
    setToken("");
    show(value);
  }
  async function clear() {
    if (active.current || readOnly || !token.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]);
    const key = token.trim();
    toggle(false);
    setBusy(true);
    setNotice("正在提交…");
    try {
      let job = await submitJob({ operation: "clear-cache", confirmed: true }, key, signal);
      while (job.status === "running" || job.status === "finalizing") {
        setNotice(states[job.status]);
        await new Promise((resolve) => setTimeout(resolve, 750));
        signal.throwIfAborted();
        job = await getJob(job.id, key, signal);
      }
      setNotice(
        job.status === "succeeded" && job.mainCache === "invalidated"
          ? "已清理，后续请求将重新加载。"
          : job.message || "清理未完成，请查看维护记录。",
      );
    } catch (error) {
      if (!controller.signal.aborted)
        setNotice(
          signal.aborted || error instanceof TypeError
            ? "连接超时或中断，请先核对维护记录。"
            : error instanceof Error
              ? error.message
              : "清理失败，请查看维护记录。",
        );
    } finally {
      active.current = null;
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap gap-2 items-center">
      {notice && <output className="muted">{notice}</output>}
      <Button variant="outline" disabled={busy || readOnly} onClick={() => toggle(true)}>
        {readOnly ? "只读模式" : "清理缓存"}
      </Button>
      <Dialog open={open} onOpenChange={toggle}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>清理接口与章节缓存？</DialogTitle>
            <DialogDescription>
              所有客户端的后续请求将重新加载数据，可能短暂变慢。保留原图、客户端缓存和请求统计。
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void clear();
            }}
          >
            <label htmlFor="clear-token" className="block">
              维护凭据
              <Input
                id="clear-token"
                type="password"
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => toggle(false)}>
                取消
              </Button>
              <Button type="submit" disabled={busy || readOnly || !token.trim()}>
                确认清理
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
