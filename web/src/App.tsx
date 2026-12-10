import { useState } from "react";
import { ArrowDown, Blocks, BookOpen, Check, Layers3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const steps = [
  "公共布局与运行总览",
  "请求与缓存监视",
  "超分监视与图片对比",
  "API 调试",
  "切换页面入口并清理旧资源",
];

export default function App() {
  const [expanded, setExpanded] = useState(false);

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center px-5 py-12 sm:px-10">
      <header className="mb-9 flex items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-xl border bg-card text-primary">
          <BookOpen aria-hidden="true" className="size-6" />
        </span>
        <div>
          <p className="font-semibold">漫画后台</p>
          <p className="text-sm text-muted-foreground">本地漫画 · 管理工作台</p>
        </div>
      </header>
      <Card className="gap-7 rounded-2xl border-border/80 py-0 shadow-none">
        <CardHeader className="gap-4 p-7 pb-0 sm:p-9 sm:pb-0">
          <Badge variant="secondary" className="gap-1.5 self-start text-sm">
            <Check className="size-3.5" aria-hidden="true" />
            基础工程已建立
          </Badge>
          <CardTitle className="text-3xl font-semibold tracking-tight">
            新的界面，从这里开始。
          </CardTitle>
          <CardDescription className="max-w-lg text-base leading-7">
            当前是独立 Web
            工程的起始页，尚未接入监控数据。现有后台页面仍然可用，各项功能将逐步迁移。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-7 p-7 pt-0 sm:p-9 sm:pt-0">
          <div className="grid gap-4 rounded-xl border bg-background/50 p-5 sm:grid-cols-2">
            <div className="flex gap-3">
              <Blocks
                className="mt-1 size-5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium">独立开发</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  保留阅读客户端和后端，分步迁移管理界面。
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <Layers3
                className="mt-1 size-5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium">统一组件</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  使用 React 与 shadcn/ui，建立可维护的页面基础。
                </p>
              </div>
            </div>
          </div>
          <Button
            variant="outline"
            aria-expanded={expanded}
            aria-controls="migration-steps"
            onClick={() => setExpanded(!expanded)}
            className="h-11 gap-2 text-sm"
          >
            {expanded ? "收起迁移顺序" : "查看迁移顺序"}
            <ArrowDown
              aria-hidden="true"
              className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          </Button>
          <ol
            id="migration-steps"
            hidden={!expanded}
            className="space-y-3 border-l border-border pl-5 text-sm leading-6 text-muted-foreground"
          >
            {steps.map((step, index) => (
              <li key={step}>
                <span className="mr-3 font-mono text-primary">
                  0{index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
      <p className="mt-6 text-sm leading-6 text-muted-foreground">
        此页面不会连接业务数据库、发送 API 请求或启动超分任务。
      </p>
    </main>
  );
}
