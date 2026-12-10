import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Menu, Library, Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { routes } from "@/routes";

export function WorkbenchLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const [focused, setFocused] = useState(false);
  const wall = focused && location.pathname === "/";
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFocused(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const page = routes.find((route) => route.path === location.pathname);
  useEffect(() => {
    document.title = `${page?.title ?? "页面不存在"} · 漫画后台`;
    window.scrollTo(0, 0);
  }, [location.pathname, page]);
  return (
    <div className={wall ? "shell is-focused" : "shell"}>
      <a href="#main-content" className="skip-link">
        跳到主要内容
      </a>
      <aside className="navigation">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <Library size={22} />
            </span>
            <span>
              Comic<span className="brand-caption">本地管理工作台</span>
            </span>
          </Link>
          <Button
            variant="ghost"
            className="mobile-menu"
            aria-expanded={open}
            aria-controls="main-navigation"
            aria-label="展开或收起导航"
            onClick={() => setOpen(!open)}
          >
            <Menu />
          </Button>
        </div>
        <nav
          id="main-navigation"
          className={open ? "nav-links is-open" : "nav-links"}
          aria-label="主导航"
        >
          {["监控", "管理"].map((group) => (
            <div className="nav-group" key={group}>
              <p className="nav-group-title">{group}</p>
              {routes
                .filter((route) => route.group === group)
                .map((route) => (
                  <NavLink key={route.path} to={route.path} end onClick={() => setOpen(false)}>
                    <route.icon size={18} />
                    <span>{route.title}</span>
                  </NavLink>
                ))}
            </div>
          ))}
          <details
            className="developer-navigation"
            key={location.pathname}
            open={page?.group === "开发工具"}
          >
            <summary className="nav-group-title">开发工具</summary>
            {routes
              .filter((route) => route.group === "开发工具")
              .map((route) => (
                <NavLink key={route.path} to={route.path} end onClick={() => setOpen(false)}>
                  <route.icon size={18} />
                  <span>{route.title}</span>
                </NavLink>
              ))}
          </details>
        </nav>
        <p className="muted nav-note">
          本地工作台
          <br />
          统计范围：当前后端进程
        </p>
      </aside>
      <main id="main-content" tabIndex={-1} className="main-content">
        <header className="page-heading">
          <div>
            <p className="muted mb-2">工作台 / {page?.group ?? "导航"}</p>
            <h1 className="text-2xl font-semibold">{page?.title ?? "页面不存在"}</h1>
            <p className="muted mt-2">{page?.description}</p>
          </div>
          {location.pathname === "/" && (
            <Button variant="outline" onClick={() => setFocused(!focused)} aria-pressed={wall}>
              {wall ? <Minimize2 /> : <Maximize2 />}
              {wall ? "退出聚焦" : "聚焦看板"}
            </Button>
          )}
        </header>
        <Outlet key={location.pathname + location.search} />
      </main>
    </div>
  );
}
