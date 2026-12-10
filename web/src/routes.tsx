import { Activity, BookOpen, FlaskConical, ScanLine } from "lucide-react";
import { DashboardPage } from "@/pages/dashboard";
import { SuperResolutionPage } from "@/pages/super-resolution";
import { ApiDebugPage } from "@/pages/api-debug";
import { MaintenancePage } from "@/pages/maintenance";

export const routes = [
  {
    path: "/maintenance.html",
    title: "书库维护",
    description: "缺失预览、同步与章节排序修复",
    icon: BookOpen,
    element: <MaintenancePage />,
  },
  {
    path: "/",
    title: "运行总览",
    description: "书库规模、服务状态与近期活动",
    icon: Activity,
    element: <DashboardPage />,
  },
  {
    path: "/requests.html",
    title: "请求与缓存",
    description: "观察请求链路、缓存与接口耗时",
    icon: BookOpen,
    element: <DashboardPage requests />,
  },
  {
    path: "/super-resolution-monitor.html",
    title: "超分监视",
    description: "只读观察处理队列与图片结果",
    icon: ScanLine,
    element: <SuperResolutionPage />,
  },
  {
    path: "/api-debug.html",
    title: "API 调试",
    description: "检查接口请求与响应",
    icon: FlaskConical,
    element: <ApiDebugPage />,
  },
];
