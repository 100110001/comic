import { useEffect, type RefObject } from "react";

// 由页面接手横划时，阻止浏览器继续惯性滚动并吞掉下一次轻触。
// 纵向滚动、双指缩放和作者书架仍由各自的滚动容器处理。
export function useHorizontalGesture(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const node = ref.current;
    if (!node || !enabled) return;
    let start: Touch | undefined;
    function begin(e: TouchEvent) {
      start =
        e.touches.length === 1 && !(e.target as Element).closest(".authorShelf,button.round")
          ? e.touches[0]
          : undefined;
    }
    function move(e: TouchEvent) {
      if (!start || !e.cancelable || e.touches.length !== 1) return;
      const dx = Math.abs(e.touches[0].clientX - start.clientX);
      const dy = Math.abs(e.touches[0].clientY - start.clientY);
      if (dx > Math.max(6, dy)) e.preventDefault();
    }
    node.addEventListener("touchstart", begin, { passive: true });
    node.addEventListener("touchmove", move, { passive: false });
    return () => {
      node.removeEventListener("touchstart", begin);
      node.removeEventListener("touchmove", move);
    };
  }, [ref, enabled]);
}
