import { apiFetch } from "@/lib/api-fetch";
import { useEffect, useState } from "react";

export function usePoll<T>(
  url: string,
  interval: number,
  validate: (value: unknown) => value is T,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState<string>();
  useEffect(() => {
    let active: AbortController | undefined;
    async function refresh() {
      if (active || document.hidden) return;
      const controller = new AbortController();
      active = controller;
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
        active = undefined;
      }
    }
    const tick = () => void refresh();
    const start = setTimeout(tick, 0);
    const timer = setInterval(tick, interval);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      active?.abort("unmount");
    };
  }, [interval, url, validate]);
  return { data, error, updated };
}
