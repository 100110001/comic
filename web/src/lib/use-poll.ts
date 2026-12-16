import { apiFetch } from "@/lib/api-fetch";
import { useCallback, useEffect, useRef, useState } from "react";

export function usePoll<T>(
  url: string,
  interval: number,
  validate: (value: unknown) => value is T,
) {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState<string>();
  const [automatic, setAutomatic] = useState(true);
  const active = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    const timer = setTimeout(() => controller.abort("timeout"), 10000);
    try {
      const response = await apiFetch(url, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const json = await response.json();
      if (controller.signal.aborted) throw Error("已取消");
      if (json.code !== 0 || !validate(json.data)) throw Error("后台响应无效");
      setData(json.data);
      setUpdated(new Date().toISOString());
      setError("");
    } catch {
      if (controller.signal.reason !== "unmount")
        setError(controller.signal.aborted ? "刷新超时" : "连接失败或响应无效");
    } finally {
      clearTimeout(timer);
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }, [url, validate]);
  useEffect(() => {
    const start = setTimeout(() => void refresh(), 0);
    return () => {
      clearTimeout(start);
      active.current?.abort("unmount");
      active.current = null;
    };
  }, [refresh]);
  useEffect(() => {
    if (!automatic) return;
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, interval);
    return () => clearInterval(timer);
  }, [automatic, interval, refresh]);
  function toggle(value: boolean) {
    setAutomatic(value);
    if (value) void refresh();
  }
  return { data, busy, error, updated, automatic, toggle, refresh };
}
