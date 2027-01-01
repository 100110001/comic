export type ThemeMode = "dark" | "light" | "system";

const key = "comic.web.theme";
const root = document.documentElement;
const system = window.matchMedia("(prefers-color-scheme: dark)");

function storedMode(): ThemeMode {
  try {
    const mode = localStorage.getItem(key);
    if (mode === "system" || mode === "light") return mode;
  } catch {
    // 存储不可用时仍支持本次页面内的主题选择。
  }
  return "dark";
}

export function currentMode(): ThemeMode {
  return root.dataset.theme as ThemeMode;
}

function isDark() {
  return currentMode() === "system" ? system.matches : currentMode() === "dark";
}

function apply() {
  root.classList.toggle("dark", isDark());
}

function transition() {
  if (root.classList.contains("dark") === isDark()) return;
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.startViewTransition(apply);
  } else apply();
}

export function setTheme(mode: ThemeMode) {
  root.dataset.theme = mode;
  transition();
  try {
    localStorage.setItem(key, mode);
  } catch {
    // 浏览器可能禁用了持久化。
  }
}

export function initializeTheme() {
  root.dataset.theme = storedMode();
  apply();
  system.addEventListener("change", transition);
  if (import.meta.hot)
    import.meta.hot.dispose(() => system.removeEventListener("change", transition));
}
