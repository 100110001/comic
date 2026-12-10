import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { routes } from "@/routes";

export function WorkbenchLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const page = routes.find((route) => route.path === location.pathname);
  useEffect(() => {
    document.title = `${page?.title ?? "页面不存在"} · 漫画后台`;
    window.scrollTo(0, 0);
  }, [location.pathname, page]);
  return (
    <div className="shell">
      <aside className="navigation">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="text-lg font-semibold">
            Comic 管理台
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
          {routes.map((route) => (
            <NavLink key={route.path} to={route.path} end onClick={() => setOpen(false)}>
              <route.icon size={18} />
              <span>{route.title}</span>
            </NavLink>
          ))}
        </nav>
        <p className="muted nav-note">
          本地工作台
          <br />
          统计范围：当前后端进程
        </p>
      </aside>
      <main className="main-content">
        <header>
          <p className="muted mb-2">COMIC / 后台管理</p>
          <h1 className="text-3xl font-semibold">{page?.title ?? "页面不存在"}</h1>
          <p className="muted mt-3">{page?.description}</p>
        </header>
        <Outlet key={location.pathname + location.search} />
      </main>
    </div>
  );
}
