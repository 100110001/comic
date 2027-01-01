import { useEffect, useState, type ReactNode } from "react";
import { version, minimumSupportedVersion } from "../../package.json";
import { checkWebVersion, checkServerVersion } from "@/lib/version";
import { versionEvents } from "@/lib/api-fetch";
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
  const [pending, setPending] = useState(true);
  const [problem, setProblem] = useState("");
  const [dismissed, setDismissed] = useState("");

  useEffect(() => {
    async function verify(signal: AbortSignal) {
      try {
        const response = await fetch("/api/health", { cache: "no-store", signal });
        if (!response.ok) throw Error();
        const body = await response.json();
        if (body.code !== 0) throw Error();
        const message = checkServerVersion(version, minimumSupportedVersion, body.data);
        if (active) setProblem(message);
      } catch {
        if (active) setProblem("无法验证后端版本，请检查后端服务后刷新");
      }
    }
    let active = true;
    let controller: AbortController | undefined;
    let recheck = false;
    async function check() {
      if (controller) return;
      controller = new AbortController();
      const timer = window.setTimeout(() => controller?.abort(), 4000);
      const verification = verify(controller.signal);
      try {
        if (import.meta.env.DEV) return;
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
        await verification;
        window.clearTimeout(timer);
        controller = undefined;
        if (active) setPending(false);
        if (active && recheck) {
          recheck = false;
          void check();
        }
      }
    }
    function onVisible() {
      if (!document.hidden) void check();
    }
    function onIncompatible() {
      if (controller) recheck = true;
      else void check();
    }
    void check();
    versionEvents.addEventListener("incompatible", onIncompatible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      controller?.abort();
      versionEvents.removeEventListener("incompatible", onIncompatible);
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
      {!update?.required &&
        (problem ? (
          <section role="alert" className="flex items-center justify-center gap-3 p-6">
            <p>{problem}</p>
            <Button onClick={() => window.location.reload()}>重新检查</Button>
          </section>
        ) : (
          children
        ))}
    </>
  );
}
