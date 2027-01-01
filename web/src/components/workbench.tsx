import { Link, useOutletContext } from "react-router-dom";
import { type ReactNode } from "react";

import { ArrowUpRight, Inbox, Maximize2, Minimize2, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { clock } from "@/lib/monitor";

export function Panel({
  title,
  children,
  note,
  className,
  action,
  id,
}: {
  action?: ReactNode;
  id?: string;
  title: string;
  className?: string;
  children: ReactNode;
  note?: string;
}) {
  return (
    <Card tabIndex={id ? -1 : undefined} id={id} className={`workbench-panel ${className ?? ""}`}>
      <CardHeader>
        <div className="panel-title">
          <CardTitle className="text-lg font-medium">{title}</CardTitle>
          {action}
        </div>
        {note && <p className="muted">{note}</p>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
export function Metric({
  label,
  value,
  note,
  href,
  icon: Icon,
  loading,
}: {
  loading?: boolean;
  icon?: LucideIcon;
  label: string;
  value: ReactNode;
  note?: string;
  href?: string;
}) {
  const content = (
    <Card className="metric-card h-full">
      <CardContent>
        <div className="metric-label">
          {Icon && <Icon size={16} aria-hidden="true" />}
          {label}
          {href && <ArrowUpRight className="ml-auto" size={16} aria-hidden="true" />}
        </div>
        <p className={loading ? "metric-value skeleton" : "metric-value"}>{value}</p>
        {note && <p className="muted">{note}</p>}
      </CardContent>
    </Card>
  );
  return href ? (
    <Link to={href} className="metric-link">
      {content}
    </Link>
  ) : (
    content
  );
}
export function Choice({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Record<string, string>;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(options).map(([key, text]) => (
          <SelectItem key={key} value={key}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export function DataTable({
  headers,
  children,
  empty,
  className,
}: {
  headers: string[];
  children: ReactNode;
  empty?: string;
  className?: string;
}) {
  return (
    <Table className={className}>
      <TableHeader>
        <TableRow>
          {headers.map((h) => (
            <TableHead key={h}>{h}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {empty ? (
          <TableRow>
            <TableCell colSpan={headers.length} className="py-8 text-center text-muted-foreground">
              <div className="empty">
                <Inbox size={24} aria-hidden="true" />
                {empty}
              </div>
            </TableCell>
          </TableRow>
        ) : (
          children
        )}
      </TableBody>
    </Table>
  );
}
export function MonitorHeader({ poll }: { poll: { error: string; updated?: string } }) {
  const { page, wall, setFocused } = useOutletContext<{
    page: { title: string; path: string };
    wall: boolean;
    setFocused: (value: boolean) => void;
  }>();
  return (
    <header className="page-heading">
      <div>
        <h1>{page.title}</h1>
        <output
          aria-live={poll.error ? "polite" : "off"}
          className={poll.error ? "poll-status text-destructive" : "poll-status muted"}
        >
          {poll.error
            ? `${poll.error} · ${poll.updated ? `数据已过时，上次更新于 ${clock(poll.updated)}` : "尚未获取数据"} · 正在自动重试`
            : poll.updated
              ? `已连接 · 更新于 ${clock(poll.updated)}`
              : "正在获取数据…"}
        </output>
      </div>
      {page.path === "/" && (
        <Button variant="outline" onClick={() => setFocused(!wall)} aria-pressed={wall}>
          {wall ? <Minimize2 /> : <Maximize2 />}
          {wall ? "退出聚焦" : "聚焦看板"}
        </Button>
      )}
    </header>
  );
}
export function DetailRow({
  label,
  value,
  note,
  href,
}: {
  label: string;
  value: ReactNode;
  note: string;
  href?: string;
}) {
  return (
    <div className="detail-row">
      <div className="flex flex-wrap justify-between gap-2">
        {href ? (
          <Link className="text-primary underline-offset-4 hover:underline" to={href}>
            {label} ↗
          </Link>
        ) : (
          <span>{label}</span>
        )}
        <strong>{value}</strong>
      </div>
      <p className="muted mt-2">{note}</p>
    </div>
  );
}
