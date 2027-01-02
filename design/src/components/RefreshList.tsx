import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../model/state";
import { Icon } from "./Controls";

// 与 Flutter 的 RefreshIndicator 一样，短列表和空态也可以从顶部拉动。
export function RefreshList({ children, refresh }: { children: ReactNode; refresh?: () => void }) {
  const { main, retry } = useApp();
  const origin = useRef<React.Touch | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div
      className="refreshList"
      onTouchStart={(e) => {
        origin.current =
          !busy &&
          e.touches.length === 1 &&
          (e.currentTarget.closest(".libraryPage") ?? main.current)?.scrollTop === 0
            ? e.touches[0]
            : null;
      }}
      onTouchMove={(e) => {
        const start = origin.current;
        if (!start) return;
        const dx = e.touches[0].clientX - start.clientX,
          dy = e.touches[0].clientY - start.clientY;
        if (Math.abs(dx) > Math.max(8, dy) || dy < 0 || e.touches.length !== 1) {
          origin.current = null;
          setPull(0);
          return;
        }
        setPull(Math.min(dy / 2, 80));
      }}
      onTouchCancel={() => setPull(0)}
      onTouchEnd={() => {
        origin.current = null;
        if (pull >= 50 && !busy) {
          setBusy(true);
          (refresh ?? retry)();
          timer.current = window.setTimeout(() => setBusy(false), 420);
        }
        setPull(0);
      }}
    >
      {(pull > 0 || busy) && (
        <span
          role="status"
          aria-label="正在刷新"
          className={"pullCue" + (busy ? " busy" : "")}
          style={{ top: (busy ? 18 : pull - 42) + "px" }}
        >
          <Icon name="refresh" />
        </span>
      )}
      {children}
    </div>
  );
}
