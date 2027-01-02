import {
  createContext,
  useContext,
  useState,
  useLayoutEffect,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { transitionTo } from "./motion";
import { order, authorId, totalPages } from "./catalog";
export const params = new URLSearchParams(location.search);
export const labels = {
  home: "首页",
  recent: "最近阅读",
  fav: "收藏",
  follows: "收藏作者",
  settings: "设置",
  search: "搜索",
  works: "作者作品",
  detail: "漫画详情",
  reader: "阅读器",
};
export type View = keyof typeof labels;
export const libraryTabs = ["recent", "fav", "follows"] as const;
export type Tab = (typeof libraryTabs)[number];
export type Route = { view: View; id: number; page: number; resume?: boolean; sequence: number[] };
export const defaults = { sort: 0, state: 0, days: 0 };
export const options = {
  theme: ["跟随系统", "浅色", "深色"],
  mode: ["跟随设备", "单页阅读", "双页阅读", "连续阅读"],
  direction: ["从左到右", "从右到左"],
  fit: ["适应窗口", "适应宽度", "实际大小"],
  canvas: ["跟随主题", "深色", "灰色", "护眼米色"],
};
export const backgrounds = ["var(--reader)", "#000", "#35383d", "#eee8da"];
export const initialSettings = {
  server: "http://127.0.0.1:8888",
  tray: true,
  theme: 0,
  mode: 0,
  direction: 0,
  fit: 0,
  canvas: 0,
};
export type Settings = typeof initialSettings;
export const readingMode = (settings: Settings, mobile: boolean) =>
  settings.mode || (mobile ? 3 : 1);
export function useMedia(query: string, fade = false) {
  const [matches, set] = useState(() => matchMedia(query).matches);
  useLayoutEffect(() => {
    const media = matchMedia(query);
    const sync = () => {
      const matches = media.matches;
      if (fade) transitionTo("theme", () => set(matches));
      else set(matches);
    };
    set(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [query, fade]);
  return matches;
}
function initialLibrary() {
  return {
    fav: [3, 8, 17, 6, 12, 2, 19, ...Array.from({ length: 28 }, (_, i) => 24 + i * 4)],
    follows: [...new Set([0, 1, 6, 5, 2, 7, 18, 21].map(authorId))],
    recent: [0, 2, 6, 15, 4, 11, 8, 3, 19, 28],
    fractions: {} as Record<number, number>,
    progress: {
      0: 1,
      2: 52,
      6: 37,
      15: totalPages(15) - 1,
      4: 118,
      11: 21,
      8: 303,
      3: 5,
      19: 9,
      28: 40,
    } as Record<number, number>,
    done: order.filter((id) => id % 8 === 7),
    seen: [] as number[],
    history: [
      "海边的来信",
      "白石紬",
      "夜行",
      "星之庭",
      "冬日手记",
      "九条灯",
      "夏日之约",
      "云上航线",
    ],
  };
}
type Library = ReturnType<typeof initialLibrary>;
function stored<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
type Toast = { message: string; action?: () => void; label?: string };
const home: Route = { view: "home", id: 0, page: 0, sequence: [] };
export function useController() {
  const narrow = useMedia("(max-width:719px)");
  const mobile =
    /Android/i.test(navigator.userAgent) || params.get("platform") === "android" || narrow;
  const [settings, setSettings] = useState(() => stored("design.settings", initialSettings));
  const systemDark = useMedia("(prefers-color-scheme: dark)", settings.theme === 0);
  const [books, setBooks] = useState(() => stored("design.books", {} as Record<string, Library>));
  const [example] = useState(initialLibrary);
  const library = books[settings.server] ?? example;
  const update = useCallback(
    (change: Partial<Library> | ((current: Library) => Partial<Library>)) =>
      setBooks((all) => {
        const current = all[settings.server] ?? example;
        const next = typeof change === "function" ? change(current) : change;
        return { ...all, [settings.server]: { ...current, ...next } };
      }),
    [settings.server, example],
  );
  // 断点和搜索历史只有在写入本机成功后才更新界面。
  const checkpoint = useRef<(() => boolean) | null>(null);
  function saveLocal(change: Partial<Library>) {
    const next = { ...books, [settings.server]: { ...library, ...change } };
    try {
      localStorage.setItem("design.books", JSON.stringify(next));
    } catch {
      return false;
    }
    setBooks(next);
    return true;
  }
  function saveHistory(history: string[], searching = false) {
    if (!saveLocal({ history }))
      notify(searching ? "搜索历史保存失败，搜索仍可继续" : "搜索历史保存失败，请重试");
  }
  const [scenario, setScenario] = useState(params.get("state"));
  const [stack, setStack] = useState<Route[]>([home]);
  const route = stack[stack.length - 1];
  const [tab, setTab] = useState<Tab>("recent");
  const [filters, setFilters] = useState(defaults);
  const [shuffled, setOrder] = useState(order);
  const [columns, setColumns] = useState(5);
  // 返回列表时先恢复已加载数量，再由页面外壳恢复滚动位置。
  const [loaded, setLoaded] = useState({ home: 0, search: 0 });
  const [searches, setSearches] = useState({
    home: { draft: "", query: "" },
    search: { draft: "", query: "" },
  });
  const [toast, setToast] = useState<Toast>();
  const [tray, setTray] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState<number[]>([]);
  const [reverse, setReverse] = useState<number[]>([]);
  const [serverDraft, setServerDraft] = useState(settings.server);
  const scroll = useRef(new Map<string, number>());
  const main = useRef<HTMLElement>(null);
  const dark = settings.theme === 2 || (!settings.theme && systemDark);
  const toTop = () => main.current?.scrollTo(0, 0);
  function notify(message: string, action?: () => void, label = "撤销") {
    setToast({ message, action, label });
  }
  useEffect(() => {
    try {
      localStorage.setItem("design.books", JSON.stringify(books));
    } catch {
      notify("本机保存失败，请重试");
    }
  }, [books]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("android", mobile);
    root.classList.toggle("debug", params.has("debug"));
    root.classList.toggle("dark", dark);
    root.classList.toggle("immersive", fullscreen && route.view === "reader" && !mobile);
    document.title = labels[route.view] + " · Comic";
  }, [dark, mobile, fullscreen, route.view]);
  const scrollKey = stack.length === 1 ? route.view : String(stack.length);
  const canBack = stack.length > 1;
  function root(view: View, clear = false) {
    function select() {
      if (view === "recent" || view === "fav" || view === "follows") setTab(view);
      if (clear) {
        setSearches((prev) => ({ ...prev, home: { draft: "", query: "" } }));
        setLoaded((old) => ({ ...old, home: 0 }));
        scroll.current.delete("home");
      }
      setStack([{ ...home, view }]);
      setFullscreen(false);
    }
    if (checkpoint.current && !checkpoint.current()) return;
    if (canBack) transitionTo("pop", select);
    else select();
  }
  function push(
    view: View,
    id = 0,
    sequence: number[] = [],
    page?: number,
    resume = page !== undefined,
  ) {
    transitionTo("push", () => {
      if (view === "search") {
        setSearches((prev) => ({ ...prev, search: { draft: "", query: "" } }));
        setLoaded((old) => ({ ...old, search: 0 }));
      }
      scroll.current.delete(String(stack.length + 1));
      setStack((old) => [...old, { view, id, sequence, page: page ?? 0, resume }]);
    });
  }
  const back = useCallback(() => {
    if (!canBack || (checkpoint.current && !checkpoint.current())) return;
    transitionTo("pop", () => {
      setStack((old) => (old.length > 1 ? old.slice(0, -1) : old));
      setFullscreen(false);
    });
  }, [canBack]);
  const preferences = useRef(settings);
  function configure(change: Partial<Settings>) {
    // 测试或保存地址期间仍可切换主题，合并到最近一次写入成功的偏好上。
    const previous = preferences.current;
    const next = { ...previous, ...change };
    try {
      localStorage.setItem("design.settings", JSON.stringify(next));
    } catch {
      if (!change.server) notify("设置保存失败，请重试");
      return false;
    }
    preferences.current = next;
    if (change.server && change.server !== previous.server) {
      setFilters(defaults);
      setOrder(order);
      setLoaded({ home: 0, search: 0 });
      setExpanded([]);
      setReverse([]);
      setSearches({ home: { draft: "", query: "" }, search: { draft: "", query: "" } });
      setToast(undefined);
      scroll.current.clear();
    }
    const apply = () => setSettings(preferences.current);
    if (change.theme !== undefined && dark !== (next.theme === 2 || (!next.theme && systemDark)))
      transitionTo("theme", apply);
    else apply();
    return true;
  }
  const retry = () => setScenario(null);
  return {
    mobile,
    settings,
    configure,
    serverDraft,
    setServerDraft,
    library,
    update,
    checkpoint,
    saveHistory,
    saveReading: saveLocal,
    route,
    root,
    push,
    back,
    tab,
    filters,
    setFilters,
    shuffled,
    setOrder,
    columns,
    setColumns,
    loaded,
    setLoaded,
    searches,
    setSearches,
    toast,
    setToast,
    notify,
    tray,
    setTray,
    fullscreen,
    setFullscreen,
    scenario,
    retry,
    main,
    toTop,
    scroll,
    scrollKey,
    canBack,
    expanded,
    setExpanded,
    reverse,
    setReverse,
  };
}
export const AppContext = createContext<ReturnType<typeof useController> | null>(null);
export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw Error("缺少应用上下文");
  return app;
}
export function toggle(list: number[], id: number) {
  return list.includes(id) ? list.filter((item) => item !== id) : [id, ...list];
}
