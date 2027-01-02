import { useLayoutEffect, useRef } from "react";
import { useApp } from "../model/state";
import { reduceMotion } from "../model/motion";

// 统一处理触屏、鼠标和键盘。只延长快点时的视觉反馈，不拦截点击或接管手势。
export function usePressFeedback() {
  useLayoutEffect(() => {
    let pressed: HTMLElement | null = null;
    let pointer: PointerEvent | undefined;
    let started = 0;
    let timer: number | undefined;
    function clear() {
      clearTimeout(timer);
      if (pressed) delete pressed.dataset.pressed;
      pressed = null;
      pointer = undefined;
    }
    function begin(event: PointerEvent | KeyboardEvent) {
      clear();
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLElement>("button:enabled, a[href]");
      if (!button || button.closest(".windowBar, .historyHandle")) return;
      if (event instanceof PointerEvent) {
        if (!event.isPrimary || event.button !== 0) return;
        pointer = event;
      } else if (event.key === " " && button instanceof HTMLAnchorElement) return;
      pressed = button;
      started = performance.now();
      button.dataset.pressed = "true";
    }
    function release() {
      pointer = undefined;
      const remaining = 90 - (performance.now() - started);
      if (remaining > 0) timer = window.setTimeout(clear, remaining);
      else clear();
    }
    const controller = new AbortController();
    const opts = { capture: true, signal: controller.signal };
    document.addEventListener("pointerdown", begin, opts);
    document.addEventListener(
      "pointermove",
      (e) => {
        if (pointer?.pointerId !== e.pointerId) return;
        if (Math.hypot(e.clientX - pointer.clientX, e.clientY - pointer.clientY) > 6) clear();
      },
      opts,
    );
    document.addEventListener(
      "pointerup",
      (e) => {
        if (pointer?.pointerId === e.pointerId) release();
      },
      opts,
    );
    document.addEventListener("pointercancel", clear, opts);
    document.addEventListener(
      "keydown",
      (e) => {
        if (!e.repeat && (e.key === " " || e.key === "Enter")) begin(e);
      },
      opts,
    );
    document.addEventListener(
      "keyup",
      (e) => {
        if (pressed && !pointer && (e.key === " " || e.key === "Enter")) release();
      },
      opts,
    );
    window.addEventListener("blur", clear, { signal: controller.signal });
    return () => {
      controller.abort();
      clear();
    };
  }, []);
}

// 按钮长按提示和截断文本共用一个顶层浮层。鼠标悬停时不显示。
export function OverflowTip() {
  const tip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = tip.current!;
    if (!node.showPopover) return;
    let timer: number;
    let origin: PointerEvent | undefined;
    let shown = false;
    function hide() {
      clearTimeout(timer);
      origin = undefined;
      shown = false;
      if (node.matches(":popover-open")) node.hidePopover();
    }
    function begin(e: PointerEvent) {
      hide();
      shown = false;
      if (e.pointerType !== "touch" || !e.isPrimary) return;
      const target = (e.target as HTMLElement).closest<HTMLElement>(
        ".ellipsis,.chapterLabel,.round[aria-label]",
      );
      if (!target) return;
      const label = target.getAttribute("aria-label");
      if (
        !label &&
        target.scrollWidth <= target.clientWidth &&
        target.scrollHeight <= target.clientHeight
      )
        return;
      origin = e;
      timer = window.setTimeout(() => {
        if (!target.isConnected) return;
        shown = true;
        const rect = target.getBoundingClientRect();
        node.textContent = label ?? target.textContent;
        node.showPopover();
        node.style.left =
          Math.max(
            8,
            Math.min(
              innerWidth - node.offsetWidth - 8,
              rect.left + (rect.width - node.offsetWidth) / 2,
            ),
          ) + "px";
        const below = rect.bottom + 8;
        node.style.top =
          Math.max(
            8,
            below + node.offsetHeight < innerHeight ? below : rect.top - node.offsetHeight - 8,
          ) + "px";
      }, 500);
    }
    function move(e: PointerEvent) {
      if (origin && Math.hypot(origin.clientX - e.clientX, origin.clientY - e.clientY) > 12) hide();
    }
    function end() {
      clearTimeout(timer);
      origin = undefined;
      if (shown) timer = window.setTimeout(hide, 1500);
    }
    function suppress(e: MouseEvent) {
      if (!shown || !e.detail) return;
      e.stopPropagation();
      e.preventDefault();
    }
    function context(e: MouseEvent) {
      if (origin || shown) e.preventDefault();
    }
    const controller = new AbortController();
    const opts = { capture: true, signal: controller.signal };
    document.addEventListener("pointerdown", begin, opts);
    document.addEventListener("pointermove", move, opts);
    document.addEventListener("pointerup", end, opts);
    document.addEventListener("pointercancel", hide, opts);
    document.addEventListener("click", suppress, opts);
    document.addEventListener("contextmenu", context, opts);
    return () => {
      controller.abort();
      hide();
    };
  }, []);
  return <div ref={tip} popover="manual" role="tooltip" className="overflowTip" />;
}

export function SnackBar() {
  const { toast, setToast } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!toast) return;
    const node = ref.current!;
    node.style.removeProperty("translate");
    const enter = reduceMotion.matches
      ? null
      : node.animate(
          [
            { opacity: 0, offset: 0 },
            { opacity: 0, offset: 0.4, easing: "ease-in" },
            { opacity: 1, offset: 0.6 },
            { opacity: 1, offset: 1 },
          ],
          250,
        );
    const timer = window.setTimeout(
      () => {
        const close = () => setToast((old) => (old === toast ? undefined : old));
        if (reduceMotion.matches) close();
        else
          node.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 250,
            fill: "forwards",
          }).onfinish = close;
      },
      4000 + (enter ? 250 : 0),
    );
    return () => {
      clearTimeout(timer);
      for (const a of node.getAnimations()) a.cancel();
    };
  }, [toast, setToast]);
  if (!toast) return null;
  return (
    <div
      id="toast"
      role="status"
      ref={ref}
      onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as Element).closest("button")) return;
        start.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current !== null)
          e.currentTarget.style.translate = "0 " + Math.max(0, e.clientY - start.current) + "px";
      }}
      onPointerUp={(e) => {
        if (
          start.current !== null &&
          e.clientY - start.current > e.currentTarget.offsetHeight * 0.4
        )
          setToast(undefined);
        start.current = null;
        e.currentTarget.style.removeProperty("translate");
      }}
      onPointerCancel={(e) => {
        start.current = null;
        e.currentTarget.style.removeProperty("translate");
      }}
    >
      {toast.message}
      {toast.action && (
        <button
          onClick={() => {
            toast.action?.();
            setToast(undefined);
          }}
        >
          {toast.label}
        </button>
      )}
    </div>
  );
}
