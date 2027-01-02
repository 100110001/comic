import { TransferProvider, QueueLink } from "./transfer";
import { Suspense, useEffect, useState } from "react";
import { Link, matchPath, NavLink, Outlet, useLocation } from "react-router-dom";
import { Menu, Monitor, Moon, Sun, X } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { version } from "../../package.json";
import { Button } from "@/components/ui/button";
import { currentMode, setTheme, type ThemeMode } from "@/lib/theme";
import { routes } from "@/routes";

const themes = [
  { value: "system", label: "跟随系统", icon: Monitor },
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
] as const;

function ThemePicker() {
  const [mode, setMode] = useState(currentMode);
  return (
    <RadioGroup.Root
      className="segments theme-picker"
      aria-label="主题模式"
      value={mode}
      onValueChange={(value) => {
        setMode(value as ThemeMode);
        setTheme(value as ThemeMode);
      }}
    >
      {themes.map(({ value, label, icon: Icon }) => (
        <RadioGroup.Item key={value} value={value} aria-label={label} title={label}>
          <Icon size={16} aria-hidden="true" />
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

export function WorkbenchLayout() {
  const location = useLocation();
  return (
    <TransferProvider>
      <PageLayout key={location.pathname} />
    </TransferProvider>
  );
}

function PageLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const [focused, setFocused] = useState(false);
  const wall = focused && location.pathname === "/";
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFocused(false);
        setOpen(false);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const page = routes.find((route) => matchPath(route.path, location.pathname));
  const maintenance = page?.path === "/maintenance";
  useEffect(() => {
    document.title = `${page?.title ?? "页面不存在"} · Comic`;
    window.scrollTo(0, 0);
  }, [location.pathname, page]);

  const links = routes.map((route) => (
    <NavLink key={route.path} to={route.path} end onClick={() => setOpen(false)}>
      <route.icon size={20} aria-hidden="true" />
      {route.title}
    </NavLink>
  ));
  return (
    <div className={wall ? "shell is-focused" : "shell"}>
      <a href="#main-content" className="skip-link">
        跳到主要内容
      </a>
      <aside className="navigation">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="brand" onClick={() => setOpen(false)}>
            <img src="/comic.png" width={40} height={40} alt="" />
            <span>
              Comic<span className="brand-caption">管理工作台</span>
            </span>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="mobile-menu"
            aria-expanded={open}
            aria-controls="main-navigation"
            aria-label="展开或收起导航"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
        <div id="main-navigation" className={open ? "nav-body is-open" : "nav-body"}>
          <nav className="nav-links" aria-label="主导航">
            {links}
            <QueueLink />
          </nav>
          <div className="nav-footer">
            <div className="flex justify-between muted">
              <span>外观</span>
              <span>v{version}</span>
            </div>
            <ThemePicker />
          </div>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="main-content">
        {maintenance && <h1 className="sr-only">{page.title}</h1>}
        {!maintenance && !page?.polling && (
          <header className="page-heading">
            <div>
              <h1>{page?.title ?? "页面不存在"}</h1>
              {page && <p className="muted">{page.description}</p>}
            </div>
          </header>
        )}
        <Suspense fallback={<output>加载页面…</output>}>
          <Outlet
            key={maintenance ? page.path : location.search}
            context={{ page, wall, setFocused }}
          />
        </Suspense>
      </main>
    </div>
  );
}
