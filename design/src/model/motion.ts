import { flushSync } from "react-dom";

export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

let transition: ViewTransition | undefined;

// 路由只截取标题栏下方的页面。主题切换则让整个旧画面淡出。
export function transitionTo(kind: "push" | "pop" | "theme", update: () => void) {
  if (reduceMotion.matches || !document.startViewTransition) {
    update();
    return;
  }
  transition?.skipTransition();
  const root = document.documentElement;
  root.dataset.motion = kind;
  const current = document.startViewTransition(() => flushSync(update));
  transition = current;
  void current.finished.finally(() => {
    if (transition !== current) return;
    delete root.dataset.motion;
    transition = undefined;
  });
}

reduceMotion.addEventListener("change", () => {
  if (reduceMotion.matches) transition?.skipTransition();
});
