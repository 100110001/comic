import { useLayoutEffect, useRef, type ReactNode } from "react";
import { params } from "../model/state";
import { reduceMotion } from "../model/motion";

type Dismiss = (after?: () => void) => void;
type Props = {
  className: string;
  label: string;
  mode?: "dialog" | "sheet" | "overlay";
  onClose: () => void;
  children: ReactNode | ((dismiss: Dismiss) => ReactNode);
};

// 对话框、底部弹层和阅读器内的即时遮罩共用焦点管理与返回键处理。
export function Modal({ className, label, mode = "dialog", onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const watermark = useRef<HTMLSpanElement>(null);
  const drag = useRef<{
    id: number;
    start: number;
    last: number;
    time: number;
    velocity: number;
    active: boolean;
  } | null>(null);
  const blockClick = useRef(false);

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    // 水印独立于弹层变换，拖动时仍固定在窗口左上角。
    watermark.current?.showPopover?.();
    // 接管向下拖动后阻止原生惯性滚动吞掉下一次轻触。
    const preventScroll = (event: TouchEvent) => {
      if (drag.current?.active && event.cancelable) event.preventDefault();
    };
    node.addEventListener("touchmove", preventScroll, { passive: false });
    return () => {
      node.removeEventListener("touchmove", preventScroll);
      node.close();
    };
  }, []);

  function dismiss(after?: () => void) {
    const node = dialog.current!;
    if (node.dataset.closing) return;
    node.dataset.closing = "true";
    delete node.dataset.dragging;
    function finish() {
      if (!node.open) return;
      node.close();
      onClose();
      after?.();
    }
    // 保持模态直到退场完成，快速重复返回不会误退下一层。
    const animations = node.getAnimations();
    if (mode === "overlay" || reduceMotion.matches || !animations.length) finish();
    else void Promise.allSettled(animations.map((animation) => animation.finished)).then(finish);
  }

  function resetDrag(node: HTMLDialogElement) {
    drag.current = null;
    delete node.dataset.dragging;
    node.style.removeProperty("--drag");
    node.style.removeProperty("--scrim");
  }

  return (
    <dialog
      ref={dialog}
      className={className}
      data-mode={mode}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onPointerDown={(e) => {
        blockClick.current = false;
        const target = e.target as HTMLElement;
        if (
          mode !== "sheet" ||
          !e.isPrimary ||
          e.button !== 0 ||
          e.currentTarget.dataset.closing ||
          target === e.currentTarget ||
          target.closest("button:not(.historyHandle),input,.seg")
        )
          return;
        const scroller = target.closest(".filterBody,.historyItems");
        if (scroller && (scroller.scrollTop > 0 || scroller.scrollHeight > scroller.clientHeight))
          return;
        drag.current = {
          id: e.pointerId,
          start: e.clientY,
          last: e.clientY,
          time: e.timeStamp,
          velocity: 0,
          active: false,
        };
      }}
      onPointerMove={(e) => {
        const state = drag.current;
        if (!state || state.id !== e.pointerId) return;
        const node = e.currentTarget;
        const dy = Math.max(0, e.clientY - state.start);
        if (!state.active) {
          if (dy < 5) return;
          state.active = true;
          blockClick.current = true;
          node.setPointerCapture(e.pointerId);
          node.dataset.dragging = "true";
        }
        const dt = e.timeStamp - state.time;
        if (dt > 0) state.velocity = ((e.clientY - state.last) * 1000) / dt;
        state.last = e.clientY;
        state.time = e.timeStamp;
        node.style.setProperty("--drag", dy + "px");
        node.style.setProperty("--scrim", String(0.32 * Math.max(0, 1 - dy / node.offsetHeight)));
      }}
      onPointerUp={(e) => {
        const state = drag.current;
        if (!state || e.pointerId !== state.id) return;
        const node = e.currentTarget;
        drag.current = null;
        if (!state.active) return;
        const fling = e.timeStamp - state.time < 90 && state.velocity > 700;
        if (fling || e.clientY - state.start > node.offsetHeight / 2) dismiss();
        else resetDrag(node);
      }}
      onPointerCancel={(e) => resetDrag(e.currentTarget)}
      onClickCapture={(e) => {
        if (blockClick.current && e.detail) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          dismiss();
      }}
    >
      {params.has("debug") && (
        <span ref={watermark} popover="manual" aria-hidden="true" className="develop">
          DEVELOP
        </span>
      )}
      {typeof children === "function" ? children(dismiss) : children}
    </dialog>
  );
}
