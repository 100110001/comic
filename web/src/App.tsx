import { useState } from "react";
import { Activity, BookOpen, FlaskConical, Menu, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardPage } from "@/pages/dashboard";

const pages = [
  { href: "/", title: "运行总览", description: "书库规模、服务状态与近期活动", icon: Activity },
  {
    href: "/requests.html",
    title: "请求与缓存",
    description: "观察请求链路、缓存与接口耗时",
    icon: BookOpen,
  },
  {
    href: "/super-resolution-monitor.html",
    title: "超分监视",
    description: "只读观察处理队列与图片结果",
    icon: ScanLine,
  },
  {
    href: "/api-debug.html",
    title: "API 调试",
    description: "检查接口请求与响应",
    icon: FlaskConical,
  },
];
export default function App() {
  const [open, setOpen] = useState(false);
  const page = pages.find((p) => p.href === location.pathname) ?? pages[0];
  return (
    <div className="shell">
      <aside className="navigation">
        <div className="flex items-center justify-between gap-3">
          <a href="/" className="text-lg font-semibold">
            Comic <span className="text-primary">管理台</span>
          </a>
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
          {pages.map((p) => (
            <a key={p.href} href={p.href} aria-current={p === page ? "page" : undefined}>
              <p.icon size={18} />
              <span>{p.title}</span>
            </a>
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
          <h1 className="text-3xl font-semibold">{page.title}</h1>
          <p className="muted mt-3">{page.description}</p>
        </header>
        <DashboardPage requests={page.href === "/requests.html"} />
      </main>
    </div>
  );
}
