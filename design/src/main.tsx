import { useRef, useEffect, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import logo from "../../app/web/icons/Icon-192.png";
import { AppContext, labels, useApp, useController, libraryTabs } from "./model/state";
import { Icon, Tool, type SymbolName } from "./components/Controls";
import { OverflowTip, SnackBar, usePressFeedback } from "./components/Feedback";
import { ContinueBar } from "./components/Catalog";
import { Home } from "./pages/Home";
import { Library, Works } from "./pages/Library";
import { Detail } from "./pages/Detail";
import { Settings, UpdateGate, useSettingsSession } from "./pages/Settings";
import { Reader } from "./pages/Reader";
import { reduceMotion } from "./model/motion";
import "./styles/index.css";

function WindowBar() {
  const { setTray, settings } = useApp();
  const [max, setMax] = useState(!!document.fullscreenElement);
  useEffect(() => {
    function sync() {
      setMax(!!document.fullscreenElement);
    }
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  function maximize() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  }
  return (
    <div className="windowBar">
      <div className="brand grow" onDoubleClick={maximize}>
        <img src={logo} width="20" alt="" />
        Comic
      </div>
      <Tool label="最小化" icon="remove" onClick={() => setTray("最小化")} />
      <Tool
        label={max ? "还原" : "最大化"}
        icon={max ? "filter_none" : "crop_square"}
        onClick={maximize}
      />
      <Tool label="关闭" icon="close" onClick={() => setTray(settings.tray ? "托盘" : "退出")} />
    </div>
  );
}
const navIcons: Record<string, SymbolName[]> = {
  home: ["menu_book_outlined", "menu_book"],
  recent: ["history", "history"],
  fav: ["favorite_border", "favorite"],
  follows: ["star_border", "star"],
  settings: ["settings_outlined", "settings"],
  mine: ["person_outline", "person"],
};
function Navigation() {
  const { root, route, mobile, tab } = useApp();
  function link(view: "home" | "settings" | typeof tab | "mine") {
    const target = view === "mine" ? tab : view;
    const selected = route.view === target;
    return (
      <button
        key={view}
        className={(mobile ? "" : "navlink ") + (selected ? "current" : "")}
        aria-current={selected ? "page" : undefined}
        data-do={"nav:" + view}
        onClick={() => root(target)}
      >
        <Icon name={navIcons[view][Number(selected)]} />
        {view === "mine" ? "我的" : labels[view]}
      </button>
    );
  }
  return mobile ? (
    <nav className="footnav" aria-label="主导航">
      {link("home")}
      {link("mine")}
      {link("settings")}
    </nav>
  ) : (
    <aside className="rail">
      <nav aria-label="主导航">
        {link("home")}
        {libraryTabs.map(link)}
      </nav>
      <div className="grow" />
      <hr />
      {link("settings")}
    </aside>
  );
}

const pages = {
  home: Home,
  search: Home,
  works: Works,
  recent: Library,
  fav: Library,
  follows: Library,
  settings: null,
  detail: Detail,
  reader: Reader,
};
function Shell() {
  usePressFeedback();
  const {
    route,
    mobile,
    scrollKey,
    scroll,
    main,
    canBack,
    back,
    tray,
    setTray,
    scenario,
    setColumns,
  } = useApp();
  const Page = pages[route.view];
  const session = useSettingsSession();
  const gate = scenario === "required" || scenario === "update";
  const nav = !canBack && !gate;
  const desktopPage = nav && !mobile ? route.view : null;
  const previous = useRef(desktopPage);
  const mobileTabs = mobile && Page === Library;
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = desktopPage;
    if (!desktopPage || !from || from === desktopPage || reduceMotion.matches) return;
    // 只移动内容，保留窗口和工作区圆角边框。
    for (const node of main.current!.children) {
      node.animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 220, easing: "cubic-bezier(.215,.61,.355,1)" },
      );
    }
  }, [desktopPage, main]);
  useLayoutEffect(() => {
    const node = main.current!;
    const header = node.querySelector("header");
    function measure() {
      const width = node.offsetWidth;
      const root = document.documentElement;
      const font = parseFloat(getComputedStyle(root).fontSize);
      root.classList.toggle("largeType", font > 20);
      root.classList.toggle("scaledLabels", (font * 14) / 16 > 16);
      root.classList.toggle("scaledFields", font > 18);
      const cols = 2 + [480, 600, 900, 1200, 1600].filter((n) => width >= n).length;
      node.style.setProperty("--cols", String(cols));
      setColumns(cols);
      node.style.setProperty("--gap", width < 600 ? "10px" : "20px");
      node.style.setProperty("--header-height", (header?.offsetHeight ?? 0) + "px");
    }
    measure();
    // 等列宽、卡片间距和页头高度确定后再恢复位置，避免滚动锚点逐次偏移。
    if (mobileTabs) {
      node.querySelectorAll<HTMLElement>(".libraryPage").forEach((page, index) => {
        page.scrollTop = scroll.current.get(libraryTabs[index]) ?? 0;
      });
    } else node.scrollTop = scroll.current.get(scrollKey) ?? 0;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (header) observer.observe(header);
    return () => observer.disconnect();
  }, [main, scroll, scrollKey, mobile, gate, mobileTabs, setColumns]);
  useEffect(() => {
    if (gate) return;
    // 系统返回键优先交给最上层的原生对话框，其次退出当前页面。
    const watcher =
      mobile && canBack && typeof CloseWatcher !== "undefined" ? new CloseWatcher() : undefined;
    watcher?.addEventListener("close", back);
    function key(e: KeyboardEvent) {
      if (!mobile && route.view === "reader" && e.key === "Escape") {
        e.preventDefault();
        back();
        return;
      }
      if (
        !watcher &&
        e.key === "Escape" &&
        !document.querySelector("dialog[open]") &&
        !document.fullscreenElement
      )
        back();
    }
    function pop() {
      const dialog = document.querySelector("dialog[open]");
      if (dialog) dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      else back();
    }
    function sideButton(e: MouseEvent) {
      if (e.button !== 3 || mobile) return;
      e.preventDefault();
      if (e.type === "mousedown") pop();
    }
    window.addEventListener("mousedown", sideButton);
    window.addEventListener("mouseup", sideButton);
    window.addEventListener("keydown", key);
    window.addEventListener("popstate", pop);
    return () => {
      watcher?.destroy();
      window.removeEventListener("mousedown", sideButton);
      window.removeEventListener("mouseup", sideButton);
      window.removeEventListener("keydown", key);
      window.removeEventListener("popstate", pop);
    };
  }, [back, canBack, scrollKey, mobile, route.view, gate]);
  return (
    <>
      {tray && (
        <div id="restore">
          <img src={logo} alt="Comic" width="48" />
          <button className="action" onClick={() => setTray("")}>
            {tray === "退出" ? "启动 Comic" : "显示主窗口"}
          </button>
          {tray === "托盘" && (
            <button className="minor" onClick={() => setTray("退出")}>
              退出
            </button>
          )}
        </div>
      )}
      {!mobile && <WindowBar />}
      {mobile && <OverflowTip />}
      <div id="shell">
        {nav && !mobile && <Navigation />}
        <main
          ref={main}
          className={mobileTabs ? "mine" : undefined}
          key={mobileTabs ? "mine" : scrollKey}
          onScroll={(e) => !mobileTabs && scroll.current.set(scrollKey, e.currentTarget.scrollTop)}
        >
          {gate ? (
            <UpdateGate update={session.update} />
          ) : Page ? (
            <Page />
          ) : (
            <Settings session={session} />
          )}
        </main>
        {nav && mobile && <Navigation />}
        {!gate && <ContinueBar />}
      </div>
      <SnackBar />
    </>
  );
}
function App() {
  const app = useController();
  return (
    <AppContext.Provider value={app}>
      <Shell />
    </AppContext.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
