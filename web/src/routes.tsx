import { Library } from "lucide-react";
import { LibraryPage } from "@/pages/library";
import { Activity, FlaskConical, Wrench, ChartNoAxesCombined } from "lucide-react";
import { DashboardPage } from "@/pages/dashboard";
import { ApiDebugPage } from "@/pages/api-debug";
import { MaintenancePage } from "@/pages/maintenance";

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
    path: "/requests",
    title: "请求与缓存",
    polling: true,
    description: "观察请求链路、缓存与接口耗时",
    icon: ChartNoAxesCombined,
    element: <DashboardPage requests />,
  },
  {
    path: "/maintenance",
    title: "书库维护",
    description: "缺失预览、同步与章节排序修复",
    icon: Wrench,
    element: <MaintenancePage />,
  },
  {
    path: "/api-debug",
    title: "API 调试",
    description: "检查接口请求与响应",
    icon: FlaskConical,
    element: <ApiDebugPage />,
  },
];
