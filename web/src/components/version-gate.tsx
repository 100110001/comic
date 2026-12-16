import { useEffect, useState, type ReactNode } from "react";
import { version } from "../../package.json";
import { checkWebVersion } from "@/lib/version";
import { Button } from "@/components/ui/button";

const key = "comic.web.version.v1";

function cachedVersion() {
  if (import.meta.env.DEV) return null;
  try {
    return checkWebVersion(version, JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return null;
  }
}

export function VersionGate({ children }: { children: ReactNode }) {
  const [update, setUpdate] = useState(cachedVersion);
  const [pending, setPending] = useState(import.meta.env.PROD);
  const [dismissed, setDismissed] = useState("");

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let active = true;
    let controller: AbortController | undefined;
    async function check() {
      if (controller) return;
      controller = new AbortController();
      const timer = window.setTimeout(() => controller?.abort(), 4000);
      try {
        const response = await fetch("/version.json", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const policy = await response.json();
        const result = checkWebVersion(version, policy);
        if (!active) return;
        setUpdate(result);
        localStorage.setItem(key, JSON.stringify(policy));
      } catch {
        // 清单不可用时保留已确认的要求，禁用存储时在线结果仍有效。
      } finally {
        window.clearTimeout(timer);
        controller = undefined;
        if (active) setPending(false);
      }
    }
    function onVisible() {
      if (!document.hidden) void check();
    }
    void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (pending && !update?.required)
    return <output className="block p-6">正在检查管理端版本…</output>;
  return (
    <>
      {update && (update.required || dismissed !== update.latest) && (
        <section
          role="alert"
          className="flex flex-wrap items-center justify-center gap-3 border-b bg-muted p-4"
        >
          <p>
            管理端 v{version} · 最新 v{update.latest}。
            {update.required ? "请刷新到新版本后继续使用。" : "有可用更新，请先保存未提交的操作。"}
          </p>
          <Button onClick={() => window.location.reload()}>刷新页面</Button>
          {!update.required && (
            <Button variant="outline" onClick={() => setDismissed(update.latest)}>
              稍后更新
            </Button>
          )}
        </section>
      )}
      {!update?.required && children}
    </>
  );
}
