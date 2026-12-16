import { Activity, FlaskConical, Wrench, ChartNoAxesCombined } from "lucide-react";
import { DashboardPage } from "@/pages/dashboard";
import { ApiDebugPage } from "@/pages/api-debug";
import { MaintenancePage } from "@/pages/maintenance";

export const routes = [
  {
    path: "/maintenance",
    title: "书库维护",
    group: "管理",
    description: "缺失预览、同步与章节排序修复",
    icon: Wrench,
    element: <MaintenancePage />,
  },
  {
    path: "/",
    title: "运行总览",
    group: "监控",
    description: "书库规模、服务状态与近期活动",
    icon: Activity,
    element: <DashboardPage />,
  },
  {
    path: "/requests",
    title: "请求与缓存",
    group: "监控",
    description: "观察请求链路、缓存与接口耗时",
    icon: ChartNoAxesCombined,
    element: <DashboardPage requests />,
  },
  {
    path: "/api-debug",
    title: "API 调试",
    group: "开发工具",
    description: "检查接口请求与响应",
    icon: FlaskConical,
    element: <ApiDebugPage />,
  },
];
