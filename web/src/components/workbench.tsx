import { Link } from "react-router-dom";
import { useId, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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
}: {
  title: string;
  className?: string;
  children: ReactNode;
  note?: string;
}) {
  return (
    <Card className={`workbench-panel ${className ?? ""}`}>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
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
}: {
  label: string;
  value: ReactNode;
  note?: string;
  href?: string;
}) {
  const content = (
    <Card className="metric-card h-full">
      <CardContent>
        <p className="muted">
          {label}
          {href && " ↗"}
        </p>
        <p className="metric-value my-2 text-2xl font-semibold">{value}</p>
        {note && <p className="muted">{note}</p>}
      </CardContent>
    </Card>
  );
  return href ? (
    <Link to={href} className="rounded-xl">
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
              {empty}
            </TableCell>
          </TableRow>
        ) : (
          children
        )}
      </TableBody>
    </Table>
  );
}
export function PollBar({
  poll,
  seconds,
}: {
  poll: {
    busy: boolean;
    error: string;
    data: unknown;
    updated?: string;
    automatic: boolean;
    toggle: (v: boolean) => void;
    refresh: () => Promise<void>;
  };
  seconds: number;
}) {
  const id = useId();
  return (
    <div className="poll-bar">
      <output className={poll.error ? "text-destructive" : "muted"}>
        {poll.error
          ? `${poll.error} · ${poll.data ? "上次数据已过时，请重试" : "尚未获取数据"}`
          : poll.updated
            ? `已连接 · 更新于 ${clock(poll.updated)}`
            : "正在获取数据…"}
      </output>
      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor={id} className="flex items-center gap-2 text-sm">
          <Checkbox
            id={id}
            checked={poll.automatic}
            onCheckedChange={(value) => poll.toggle(value === true)}
          />
          每 {seconds} 秒自动刷新
        </Label>
        <Button variant="outline" disabled={poll.busy} onClick={() => void poll.refresh()}>
          {poll.busy ? "刷新中…" : "立即刷新"}
        </Button>
      </div>
    </div>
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
