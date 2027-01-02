import { lazy } from "react";
import {
  Library,
  Activity,
  FlaskConical,
  Wrench,
  ChartNoAxesCombined,
  FolderInput,
  ListChecks,
  ArchiveRestore,
} from "lucide-react";
import { ImportPage } from "@/pages/import";
import { TasksPage } from "@/pages/tasks";
import { BackupsPage } from "@/pages/backups";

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
    polling: true,
    description: "书库规模、服务状态与近期活动",
    icon: Activity,
    element: <DashboardPage />,
  },
  {
    path: "/library",
    title: "漫画列表",
    description: "搜索漫画和作者，查看章节与原图",
    icon: Library,
    element: <LibraryPage />,
  },
  {
    path: "/import",
    title: "导入漫画",
    icon: FolderInput,
    description: "选择本机目录，核对章节差异后逐本上传",
    element: <ImportPage />,
  },
  {
    path: "/tasks",
    title: "任务队列",
    icon: ListChecks,
    description: "跟踪上传与入库进度，管理等待顺序和异常任务",
    element: <TasksPage />,
  },
  {
    path: "/maintenance",
    title: "书库维护",
    description: "健康检查、全库同步、目录整理预览与排序修复",
    icon: Wrench,
    element: <MaintenancePage />,
  },
  {
    path: "/backups",
    title: "备份管理",
    icon: ArchiveRestore,
    description: "查看、对比和恢复替换前的章节",
    element: <BackupsPage />,
  },
  {
    path: "/requests",
    title: "请求与缓存",
    polling: true,
    description: "观察请求链路、缓存与接口耗时",
    icon: ChartNoAxesCombined,
    element: <DashboardPage requests />,
  },
  {
    path: "/api-debug",
    title: "API 调试",
    description: "检查接口请求与响应",
    icon: FlaskConical,
    element: <ApiDebugPage />,
  },
];
