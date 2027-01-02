import { useEffect, useRef, type PointerEvent as ReactPointer } from "react";
import type { ReaderState } from "./reader";
import { useApp } from "./state";

type Drag = {
  pointer: number;
  node: HTMLElement;
  x: number;
  y: number;
  left: number;
  top: number;
  lastX: number;
  lastTime: number;
  velocity: number;
  axis?: "x" | "y";
};

export function useReaderGestures(r: ReaderState) {
  const { mobile } = useApp();
  const drag = useRef<Drag | null>(null);
  const tap = useRef<{ x: number; y: number; time: number } | null>(null);
  const pointer = useRef("");
  const pinch = useRef(0);
  const beyondEnd = useRef(false);
  const touch = useRef<{ x: number; y: number; atEnd: boolean } | null>(null);

  useEffect(() => {
    if (r.panel || r.failed) return;
    const node = r.pages.current!;
    function key(e: KeyboardEvent) {
      if (mobile || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented) return;
      const keys: Record<string, () => void> = {
        ArrowLeft: () => r.turn(-r.direction),
        ArrowRight: () => r.turn(r.direction),
        " ": () => r.turn(1),
        PageUp: () => r.goChapter(r.current - 1),
        PageDown: () => r.goChapter(r.current + 1),
        Home: () => r.go(r.current * r.size),
        End: () => r.go((r.current + 1) * r.size - 1),
      };
      if (Object.hasOwn(keys, e.key)) {
        e.preventDefault();
        keys[e.key]();
      }
    }
    function wheel(e: WheelEvent) {
      if (!e.deltaY) return;
      if (e.ctrlKey) {
        e.preventDefault();
        if (r.stream) r.setZoom(r.zoom * Math.exp(-e.deltaY / 600));
        return;
      }
      const slot = (e.target as Element).closest<HTMLElement>(".pageSlot") ?? node;
      const down = e.deltaY > 0;
      if (down ? slot.scrollTop + slot.clientHeight < slot.scrollHeight - 1 : slot.scrollTop > 1)
        return;
      e.preventDefault();
      if (!r.stream) r.turn(down ? 1 : -1);
      else if (down && !mobile) r.advance();
    }
    function distance(t: TouchList) {
      return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    }
    function start(e: TouchEvent) {
      const t = e.touches;
      beyondEnd.current = false;
      touch.current =
        t.length === 1
          ? {
              x: t[0].clientX,
              y: t[0].clientY,
              atEnd: node.scrollHeight - node.clientHeight - node.scrollTop <= 1,
            }
          : null;
      if (t.length > 1) {
        tap.current = null;
        drag.current = null;
        pinch.current = t.length === 2 && r.stream ? distance(t) / r.zoom : 0;
      }
    }
    function move(e: TouchEvent) {
      const t = e.touches;
      if (t.length >= 2) {
        if (e.cancelable) e.preventDefault();
        if (t.length === 2 && pinch.current) r.setZoom(distance(t) / pinch.current);
        return;
      }
      const origin = touch.current;
      if (!origin) return;
      const dx = origin.x - t[0].clientX,
        dy = origin.y - t[0].clientY;
      if (!r.stream && Math.abs(dx) > Math.max(6, Math.abs(dy)) && e.cancelable) e.preventDefault();
      if (
        mobile &&
        r.stream &&
        dy > Math.max(12, Math.abs(dx)) &&
        node.scrollHeight - node.clientHeight - node.scrollTop <= 1
      ) {
        if (origin.atEnd) {
          if (e.cancelable) e.preventDefault();
          beyondEnd.current = true;
        } else {
          origin.atEnd = true;
          origin.y = t[0].clientY;
        }
      }
    }
    function end(event: TouchEvent) {
      // 等该次手势结束再换书，防止惯性把新书第一页推走。
      if (
        event.type === "touchend" &&
        beyondEnd.current &&
        node.scrollHeight - node.clientHeight - node.scrollTop <= 1
      )
        r.overscroll();
      beyondEnd.current = false;
      touch.current = null;
      pinch.current = 0;
    }
    window.addEventListener("keydown", key);
    node.addEventListener("wheel", wheel, { passive: false });
    node.addEventListener("touchstart", start, { passive: true });
    node.addEventListener("touchmove", move, { passive: false });
    node.addEventListener("touchend", end);
    node.addEventListener("touchcancel", end);
    return () => {
      window.removeEventListener("keydown", key);
      node.removeEventListener("wheel", wheel);
      node.removeEventListener("touchstart", start);
      node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end);
      node.removeEventListener("touchcancel", end);
    };
  });

  function onPointerDown(e: ReactPointer<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest("button")) return;
    pointer.current = e.pointerType;
    const node = (e.target as Element).closest<HTMLElement>(".pageSlot") ?? e.currentTarget;
    drag.current = {
      node,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: node.scrollLeft,
      top: node.scrollTop,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      velocity: 0,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: ReactPointer<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = d.x - e.clientX,
      dy = d.y - e.clientY;
    if (!d.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 6)
      d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    if (!d.axis) return;
    const dt = e.timeStamp - d.lastTime;
    if (dt > 0) d.velocity = (1000 * (d.lastX - e.clientX)) / dt;
    d.lastX = e.clientX;
    d.lastTime = e.timeStamp;
    // 纵向阅读和横向平移分开识别，避免横拖时的细小抖动触发续章。
    if (e.pointerType === "touch" && (r.stream || d.axis === "y")) return;
    if (d.axis === "x") d.node.scrollLeft = d.left + dx;
    else d.node.scrollTop = d.top + dy;
  }
  function onPointerUp(e: ReactPointer<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    const dx = d.x - e.clientX;
    if (!d.axis && mobile && e.pointerType === "touch" && e.timeStamp - d.lastTime < 300) {
      const old = tap.current;
      if (
        old &&
        e.timeStamp - old.time < 300 &&
        Math.hypot(old.x - e.clientX, old.y - e.clientY) < 48
      ) {
        r.setBar((v) => !v);
        tap.current = null;
      } else tap.current = { x: e.clientX, y: e.clientY, time: e.timeStamp };
      return;
    }
    if (r.stream || d.axis !== "x" || d.node.scrollWidth > d.node.clientWidth + 1) return;
    const velocity = e.timeStamp - d.lastTime < 100 ? d.velocity : 0;
    if (Math.abs(velocity) >= 100 || Math.abs(dx) >= 56)
      r.turn(Math.sign(Math.abs(velocity) >= 100 ? velocity : dx) * r.direction);
  }
  function onDoubleClick(e: React.MouseEvent) {
    if (mobile && pointer.current !== "touch" && !(e.target as Element).closest("button"))
      r.setBar((v) => !v);
  }
  return {
    onDoubleClick,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: () => {
      drag.current = null;
      tap.current = null;
    },
  };
}
