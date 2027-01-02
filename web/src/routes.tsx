import { lazy } from "react";
import {
  Library,
  Activity,
  FlaskConical,
  Wrench,
  ChartNoAxesCombined,
  FolderInput,
} from "lucide-react";
import { ImportPage } from "@/pages/import";

const LibraryPage = lazy(() => import("@/pages/library").then((m) => ({ default: m.LibraryPage })));
const DashboardPage = lazy(() =>
  import("@/pages/dashboard").then((m) => ({ default: m.DashboardPage })),
);
const ApiDebugPage = lazy(() =>
  import("@/pages/api-debug").then((m) => ({ default: m.ApiDebugPage })),
);
const MaintenancePage = lazy(() =>
  import("@/pages/maintenance").then((m) => ({ default: m.MaintenancePage })),
);

export const routes = [
  {
    path: "/",
    title: "运行总览",
    icon: Activity,
    element: <DashboardPage />,
  },
  {
    path: "/library",
    title: "漫画列表",
    icon: Library,
    element: <LibraryPage />,
  },
  {
    path: "/import",
    title: "导入漫画",
    icon: FolderInput,
    element: <ImportPage />,
  },
  {
    path: "/maintenance",
    title: "书库维护",
    icon: Wrench,
    element: <MaintenancePage />,
  },
  {
    path: "/requests",
    title: "请求与缓存",
    icon: ChartNoAxesCombined,
    element: <DashboardPage requests />,
  },
  {
    path: "/api-debug",
    title: "API 调试",
    icon: FlaskConical,
    element: <ApiDebugPage />,
  },
];
