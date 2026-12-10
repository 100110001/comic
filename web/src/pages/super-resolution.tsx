/* oxlint-disable jsx-a11y/prefer-tag-over-role -- 这是带数值和键盘操作的窗口分隔器，不是静态 hr 分隔线。 */
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { TableCell, TableRow } from "@/components/ui/table";
import { Choice, DataTable, Metric, Panel, PollBar } from "@/components/workbench";
import { ImagePreview, type PreviewPreferences } from "@/components/image-preview";
import {
  clock,
  kindNames,
  ms,
  num,
  pct,
  queryValue,
  statusNames,
  summary,
  validMonitor,
  type Monitor,
} from "@/lib/monitor";
import { usePoll } from "@/lib/use-poll";

export function SuperResolutionPage() {
  const poll = usePoll("/api/super-resolution/monitor", 2000, validMonitor);
  return (
    <>
      <PollBar poll={poll} seconds={2} />
      {poll.data ? (
        <MonitorWorkspace data={poll.data} />
      ) : (
        <div className="metrics">
          {["累计提交", "排队中", "正在处理", "配置状态"].map((label) => (
            <Metric key={label} label={label} value="—" note="尚未获取数据" />
          ))}
        </div>
      )}
    </>
  );
}

function MonitorWorkspace({ data }: { data: Monitor }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(() => queryValue("status", Object.keys(statusNames), "all"));
  const [kind, setKind] = useState(() => queryValue("kind", Object.keys(kindNames), "all"));
  const [selected, setSelected] = useState<number | null | undefined>(undefined);
  const [ratio, setRatio] = useState(0.6);
  const [previewPreferences, setPreviewPreferences] = useState<PreviewPreferences>({
    mode: "compare",
    split: 50,
    zoom: "fit",
  });
  const layout = useRef<HTMLDivElement>(null);
  const records = data.requests;
  if (selected === undefined && records.length) {
    const requested = Number(new URLSearchParams(location.search).get("request"));
    setSelected(
      records.find((r) => r.id === requested)?.id ??
        records.find(
          (r) => (status === "all" || r.status === status) && (kind === "all" || r.kind === kind),
        )?.id ??
        records[0].id,
    );
  } else if (selected != null && !records.some((r) => r.id === selected)) setSelected(null);
  const record = records.find((r) => r.id === selected);
  const visible = records.filter(
    (r) =>
      (status === "all" || r.status === status) &&
      (kind === "all" || r.kind === kind) &&
      `${r.filename} ${r.imageId}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const s = summary(data);
  function adjust(value: number) {
    const width = (layout.current?.clientWidth ?? 1000) - 8;
    setRatio(Math.max(320 / width, Math.min(1 - 280 / width, value)));
  }
  function drag(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const rect = layout.current?.getBoundingClientRect();
    if (rect) adjust((event.clientX - rect.left) / (rect.width - 8));
  }
  function filterShortcut(type: "failed" | "cache") {
    setSearch("");
    setStatus(type === "failed" ? "failed" : "all");
    setKind(type === "cache" ? "cache" : "all");
    setSelected(
      records.find((r) => (type === "failed" ? r.status === "failed" : r.kind === "cache"))?.id ??
        null,
    );
  }
  return (
    <>
      <div className="metrics">
        <Metric
          label="累计提交"
          value={num(data.total)}
          note={`本次运行 · 保留最近 ${data.limit} 条`}
        />
        <Metric label="排队中" value={num(data.queued)} />
        <Metric label="正在处理" value={num(data.running)} />
        <Metric
          label="超分配置"
          value={data.enabled ? "已启用" : "已关闭"}
          note="配置启用不代表引擎可用"
        />
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <span>成功率 {pct(s.success, s.ended.length)}</span>
        <Button variant="outline" onClick={() => filterShortcut("failed")}>
          失败 {s.ended.length - s.success}
        </Button>
        <Button variant="outline" onClick={() => filterShortcut("cache")}>
          缓存命中 {s.hits}
        </Button>
        <span>共享 {s.shared}</span>
        <span>
          平均总耗时{" "}
          {ms(
            s.ended.length
              ? s.ended.reduce((n, r) => n + (r.elapsedMs ?? 0), 0) / s.ended.length
              : null,
          )}
        </span>
        <span className="muted">基于保留明细 · 成功率与平均耗时只含已结束请求，耗时含排队</span>
      </div>
      <div
        ref={layout}
        className="monitor-grid"
        style={
          { "--list-share": `${ratio}fr`, "--preview-share": `${1 - ratio}fr` } as CSSProperties
        }
      >
        <Panel title="最近超分请求" note="选择文件名查看原图与增强结果。监视页保持只读。">
          <div className="filters mb-4">
            <Input
              aria-label="搜索文件名或图片 ID"
              placeholder="搜索文件名或图片 ID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Choice
              label="请求状态"
              value={status}
              onChange={setStatus}
              options={{ all: "全部状态", ...statusNames }}
            />
            <Choice
              label="处理类型"
              value={kind}
              onChange={setKind}
              options={{ all: "全部处理类型", ...kindNames }}
            />
          </div>
          <div className="monitor-table-scroll">
            <DataTable
              className="monitor-table"
              headers={["序号", "文件 / 图片 ID", "状态", "处理类型", "耗时", "请求时间"]}
              empty={
                !visible.length
                  ? records.length
                    ? "没有匹配的请求"
                    : "尚无超分请求。在阅读器开启超分后可观察处理过程。"
                  : undefined
              }
            >
              {visible.map((r) => (
                <TableRow
                  key={r.id}
                  data-state={r.id === selected ? "selected" : undefined}
                  onClick={() => setSelected(r.id)}
                >
                  <TableCell>#{r.id}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        className="truncate text-left hover:underline"
                        title={r.filename}
                        aria-pressed={r.id === selected}
                        onClick={() => setSelected(r.id)}
                      >
                        {r.filename}
                      </button>
                      <span className="muted shrink-0">图片 {r.imageId}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      className="text-sm"
                      variant={r.status === "failed" ? "destructive" : "secondary"}
                    >
                      {statusNames[r.status] ?? r.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {kindNames[r.kind ?? ""] ?? (r.status === "failed" ? "提交失败" : "正在提交")}
                  </TableCell>
                  <TableCell>{ms(r.elapsedMs)}</TableCell>
                  <TableCell>{clock(r.requestedAt)}</TableCell>
                </TableRow>
              ))}
            </DataTable>
          </div>
        </Panel>
        <div
          className="layout-divider"
          role="separator"
          tabIndex={0}
          aria-label="调整列表与预览宽度"
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuetext={`列表 ${Math.round(ratio * 100)}%`}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag(event);
          }}
          onPointerMove={drag}
          onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
          onPointerCancel={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
          onKeyDown={(event) => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
              event.preventDefault();
              adjust(
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? 1
                    : ratio + (event.key === "ArrowLeft" ? -0.02 : 0.02),
              );
            }
          }}
        />
        <Panel title="图片对比">
          {record ? (
            <ImagePreview
              key={`${record.id}:${record.status}:${record.originalUrl}:${record.url}`}
              record={record}
              preferences={previewPreferences}
              onPreferencesChange={setPreviewPreferences}
            />
          ) : (
            <p className="empty">从请求表格选择一行，查看图片对比。</p>
          )}
        </Panel>
      </div>
      <p className="muted">
        记录最近 {data.limit} 次超分提交，累计数覆盖本次运行；后端重启后清空。
      </p>
    </>
  );
}
