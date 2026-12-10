import { Link } from "react-router-dom";
import { ArrowUpRight, Wrench, Activity, ScanLine } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TableCell, TableRow } from "@/components/ui/table";
import { Choice, DataTable, DetailRow, Metric, Panel, PollBar } from "@/components/workbench";
import { Trend } from "@/components/trend";
import {
  bytes,
  cacheNames,
  categories,
  clock,
  ms,
  num,
  pct,
  queryValue,
  summary,
  validDashboard,
  type Category,
  type Dashboard,
  type Observation,
} from "@/lib/monitor";
import { usePoll } from "@/lib/use-poll";

function cacheAvailabilityLabel(value?: string) {
  switch (value) {
    case "enabled":
      return "可尝试";
    case "disabled":
      return "已停用";
    case "paused":
      return "维护中暂停";
    case "unavailable":
      return "不可用";
    default:
      return "未知（旧版快照）";
  }
}

export function DashboardPage({ requests = false }: { requests?: boolean }) {
  const poll = usePoll("/api/admin/dashboard", 5000, validDashboard);
  return (
    <>
      <PollBar poll={poll} seconds={5} />
      {poll.data ? (
        <>
          <p className="muted">
            统计始于 {new Date(poll.data.traffic.startedAt).toLocaleString("zh-CN")}
            。本进程累计与近期明细分别计算，重启清空；HTTP 和超分提交各保留最多{" "}
            {poll.data.traffic.limit} 条。监视轮询不计入业务请求。
          </p>
          {requests ? <Requests data={poll.data} /> : <Overview data={poll.data} />}
        </>
      ) : (
        <div className="metrics">
          {(requests
            ? ["HTTP 请求", "失败 / 中断", "平均响应耗时", "响应数据量"]
            : ["漫画总数", "章节总数", "图片总数", "超分缓存占用"]
          ).map((label) => (
            <Metric key={label} label={label} value="—" note="尚未获取数据" />
          ))}
        </div>
      )}
    </>
  );
}

function Overview({
  data: { infrastructure: i, traffic: t, superResolution: sr, timestamp },
}: {
  data: Dashboard;
}) {
  const s = summary(sr),
    totals = t.totals;
  const errors = [
    ...t.records
      .filter((r) => r.aborted || r.status >= 400)
      .map((r) => ({
        key: `http-${r.id}`,
        type: categories[r.category],
        name: r.path,
        result: r.aborted ? "连接中断" : String(r.status),
        at: r.requestedAt,
        href: `/requests.html?category=${r.category}&status=failed`,
      })),
    ...sr.requests
      .filter((r) => r.status === "failed")
      .map((r) => ({
        key: `sr-${r.id}`,
        type: "超分处理",
        name: r.filename,
        result: r.error || "处理失败",
        at: r.requestedAt,
        href: `/super-resolution-monitor.html?status=failed&request=${r.id}`,
      })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);
  return (
    <div className="overview-grid">
      <section className="quick-actions" aria-label="常用操作">
        {[
          {
            href: "/maintenance.html",
            icon: Wrench,
            title: "管理书库",
            note: "先预览，再确认同步与修复",
          },
          {
            href: "/requests.html?category=all&status=failed",
            icon: Activity,
            title: "排查异常",
            note: "查看失败请求与处理耗时",
          },
          {
            href: "/super-resolution-monitor.html",
            icon: ScanLine,
            title: "查看超分",
            note: "跟踪队列，对比图片结果",
          },
        ].map((item) => (
          <Link key={item.href} to={item.href} className="quick-action">
            <item.icon size={20} />
            <span>
              <strong>{item.title}</strong>
              <span className="muted">{item.note}</span>
            </span>
            <ArrowUpRight size={16} />
          </Link>
        ))}
      </section>
      <div className="metrics library-metrics">
        <Metric label="漫画总数" value={num(i.library.comics)} note="已入库漫画" />
        <Metric label="章节总数" value={num(i.library.chapters)} note="所有漫画章节" />
        <Metric label="图片总数" value={num(i.library.images)} note="已索引的原图" />
        <Metric
          label="超分缓存占用"
          value={bytes(i.cache.bytes)}
          note={`${num(i.cache.count)} 个文件 / 上限 ${bytes(i.cache.maxBytes)}${i.cache.status === "unavailable" ? " · 目录不可读" : ""}`}
        />
      </div>
      <Panel
        className="overview-services"
        title="运行状态"
        note="基础信息每 15 秒更新。配置启用不代表引擎可用；Redis 连接不保证每次缓存操作成功。"
      >
        <div className="service-grid">
          {[
            ["后台服务", "在线"],
            ["数据库", i.library.status === "ready" ? "可用" : "不可用"],
            ["Redis 连接", i.redis === "ready" ? "已连接" : "不可用"],
            ["章节缓存", cacheAvailabilityLabel(i.redisCache?.chapter)],
            ["接口缓存", cacheAvailabilityLabel(i.redisCache?.api)],
            ["超分配置", sr.enabled ? "已启用" : "已关闭"],
          ].map(([label, value]) => (
            <div key={label} className="service-item">
              <span>{label}</span>
              <Badge variant="secondary" className="text-sm">
                {value}
              </Badge>
            </div>
          ))}
        </div>
        <p className="muted mt-4">
          缓存已停用时继续查询数据库；修复 Redis 后重启后端，并确认启动时缓存失效成功。
          “可尝试”只表示当前策略允许使用，不保证每次缓存操作成功。
        </p>
      </Panel>
      <div className="metrics traffic-metrics">
        <Metric
          label="普通接口"
          value={num(totals.api.requests)}
          note="本次运行请求数"
          href="/requests.html?category=api"
        />
        <Metric
          label="图片请求"
          value={num(totals.image.requests)}
          note="到达后端的原图请求"
          href="/requests.html?category=image"
        />
        <Metric
          label="超分提交"
          value={num(sr.total)}
          note={`${sr.queued} 排队 · ${sr.running} 处理中`}
          href="/super-resolution-monitor.html"
        />
        <Metric
          label="HTTP 异常"
          value={num(Object.values(totals).reduce((n, v) => n + v.failed, 0))}
          note="各链路失败状态或连接中断"
          href="/requests.html?category=all&status=failed"
        />
      </div>
      <Panel
        className="overview-trend"
        title="HTTP 请求趋势"
        note="最近十五分钟 · HTTP 与超分提交是独立维度，不相加"
      >
        <Trend records={t.records} timestamp={timestamp} stacked />
      </Panel>
      <div className="two-panels">
        <Panel title="缓存观察">
          <DetailRow
            label="接口 Redis 命中"
            value={pct(totals.api.hit, totals.api.hit + totals.api.miss)}
            note="仅包括实际查询缓存且可用的请求"
            href="/requests.html?category=api&cache=hit"
          />
          <DetailRow
            label="原图 304 协商缓存"
            value={`${num(totals.image.notModified)} 次`}
            note="浏览器本地命中不经过后端"
            href="/requests.html?category=image&status=304"
          />
          <DetailRow
            label="超分缓存命中"
            value={pct(s.hits, s.known.length)}
            note="近期已知处理类型 · 共享任务单列"
            href="/super-resolution-monitor.html?kind=cache"
          />
        </Panel>
        <Panel title="超分处理">
          <DetailRow
            label="任务队列"
            value={`${sr.queued} 排队 / ${sr.running} 运行`}
            note="推理串行执行；请求可能共享任务"
          />
          <DetailRow
            label="近期成功率"
            value={pct(s.success, s.ended.length)}
            note="仅统计已结束的保留请求"
          />
          <DetailRow
            label="共享任务"
            value={num(s.shared)}
            note="复用在途任务，不计入缓存命中"
            href="/super-resolution-monitor.html?kind=shared"
          />
        </Panel>
      </div>
      <Panel title="近期异常" note="仅展示最近保留的六条异常；无记录不代表全部历史请求均成功。">
        <DataTable
          headers={["类别", "请求", "结果", "时间"]}
          empty={!errors.length ? "目前没有异常记录" : undefined}
        >
          {errors.map((r) => (
            <TableRow key={r.key}>
              <TableCell>{r.type}</TableCell>
              <TableCell>
                <Link className="text-primary break-all" to={r.href}>
                  {r.name}
                </Link>
              </TableCell>
              <TableCell className="whitespace-normal">{r.result}</TableCell>
              <TableCell>{clock(r.at)}</TableCell>
            </TableRow>
          ))}
        </DataTable>
      </Panel>
    </div>
  );
}

function ObservationLine({
  value,
  label,
  available = true,
}: {
  value?: Observation;
  label: string;
  available?: boolean;
}) {
  return (
    <p className="muted">
      {value && available
        ? `${label} ${ms(value.elapsedMs)} · ${value.attempts} 次 · 失败 ${value.failed} · 未完成 ${value.pending}`
        : `${label}：未采集`}
    </p>
  );
}
function readablePath(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function Requests({ data }: { data: Dashboard }) {
  const [category, setCategory] = useState(() =>
    queryValue("category", Object.keys(categories), "api"),
  );
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(() =>
    queryValue("status", ["failed", "success", "304"], "all"),
  );
  const [cache, setCache] = useState(() => queryValue("cache", Object.keys(cacheNames), "all"));
  const { traffic: t, superResolution: sr, infrastructure: i } = data;
  const total =
    category === "all"
      ? Object.values(t.totals).reduce((a, v) => ({
          requests: a.requests + v.requests,
          failed: a.failed + v.failed,
          notModified: a.notModified + v.notModified,
          bytes: a.bytes + v.bytes,
          unknownBytes: a.unknownBytes + v.unknownBytes,
          elapsedMs: a.elapsedMs + v.elapsedMs,
          hit: a.hit + v.hit,
          miss: a.miss + v.miss,
          unavailable: a.unavailable + v.unavailable,
          unused: a.unused + v.unused,
        }))
      : t.totals[category as Category];
  const records = t.records.filter((r) => category === "all" || r.category === category);
  const routes = t.routes?.filter((r) => category === "all" || r.category === category);
  const visible = records.filter(
    (r) =>
      `${r.path} ${r.method} ${r.requestId ?? ""}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()) &&
      (status === "all" ||
        (status === "failed" && (r.aborted || r.status >= 400)) ||
        (status === "success" && !r.aborted && r.status >= 200 && r.status < 400) ||
        (status === "304" && r.status === 304)) &&
      (category !== "api" || cache === "all" || r.cache === cache),
  );
  const s = summary(sr);
  return (
    <>
      <Tabs
        value={category}
        onValueChange={(v) => {
          setCategory(v);
          setCache("all");
        }}
      >
        <TabsList className="h-auto flex-wrap">
          {Object.entries(categories).map(([key, label]) => (
            <TabsTrigger value={key} key={key}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="metrics">
        <Metric
          label="HTTP 请求"
          value={num(total.requests)}
          note={`本次运行 · ${categories[category as keyof typeof categories]}`}
        />
        <Metric label="失败 / 中断" value={num(total.failed)} note="包含 4xx、5xx 与连接中断" />
        <Metric
          label="平均响应耗时"
          value={ms(total.requests ? total.elapsedMs / total.requests : null)}
          note="本次运行 · 含排队等待"
        />
        <Metric
          label="响应数据量"
          value={bytes(total.bytes)}
          note={
            total.unknownBytes
              ? `${total.unknownBytes} 次响应未计入 · 仅统计内容`
              : "仅统计返回内容"
          }
        />
      </div>
      <Panel title="HTTP 请求趋势">
        <Trend records={records} timestamp={data.timestamp} />
      </Panel>
      <Panel title="缓存详情">
        {category === "all" ? (
          <>
            <DetailRow
              label="按链路观察"
              value="普通接口 / 原图 / 超分"
              note="选择分类查看对应缓存；三类缓存不能合成统一命中率"
            />
            <DetailRow
              label="监视范围"
              value="当前后端进程"
              note="不包含浏览器本地缓存命中；监视轮询不计入业务请求"
            />
          </>
        ) : category === "api" ? (
          <>
            <DetailRow
              label="Redis 命中率"
              value={pct(total.hit, total.hit + total.miss)}
              note="只统计缓存查询成功的请求"
            />
            <DetailRow
              label="命中 / 未命中"
              value={`${total.hit} / ${total.miss}`}
              note="列表、搜索、详情、阅读与收藏缓存 60 秒；章节图片缓存 24 小时"
            />
            <DetailRow
              label="不可用 / 未使用"
              value={`${total.unavailable} / ${total.unused}`}
              note="不可用时回退查询；未使用缓存不算未命中"
            />
          </>
        ) : category === "image" ? (
          <>
            <DetailRow
              label="304 协商缓存"
              value={`${num(total.notModified)} 次`}
              note="原图 HTTP 缓存有效期 1 小时"
            />
            <DetailRow
              label="客户端本地命中"
              value="不可观测"
              note="浏览器或客户端直接使用本地缓存，不会请求后端"
            />
            <DetailRow
              label="统计范围"
              value="到达后端的请求"
              note="响应体大小依据完成响应的 Content-Length；304 和 HEAD 为零"
            />
          </>
        ) : (
          <>
            <DetailRow
              label="超分磁盘命中"
              value={pct(s.hits, s.known.length)}
              note="最近保留的提交记录；与 HTTP 请求数独立"
              href="/super-resolution-monitor.html?kind=cache"
            />
            <DetailRow
              label="新推理 / 共享"
              value={`${s.known.filter((r) => r.kind === "inference").length} / ${s.shared}`}
              note="共享的是在途任务，非磁盘缓存命中"
            />
            <DetailRow
              label="已发布文件"
              value={`${bytes(i.cache.bytes)} / ${bytes(i.cache.maxBytes)}`}
              note={
                i.cache.status === "unavailable"
                  ? "缓存目录不可读"
                  : `${num(i.cache.count)} 个文件 · 容量每 15 秒更新`
              }
            />
            <DetailRow
              label="增强图 304"
              value={`${num(total.notModified)} 次`}
              note="增强文件 HTTP 缓存 1 天；超分专用接口及文件传输归本类，统一图片解析归普通接口"
            />
          </>
        )}
      </Panel>
      {category === "upscale" && (
        <Panel
          title="超分提交总耗时趋势"
          note="只统计已结束请求，含排队、缓存命中和共享任务，不是纯推理耗时"
        >
          <Trend records={s.ended} timestamp={data.timestamp} />
        </Panel>
      )}
      <Panel
        title="接口耗时汇总"
        note="全局最近 500 条已结束请求窗口（非每接口 500 条），包含失败及中断；仅随类别切换。P95 为升序第 ceil(0.95 × 样本数) 项，小样本不代表长期性能。排除监视、策略、任务状态与健康检查轮询；不是 SQL 或 GPU 耗时。"
      >
        <p className="muted mb-3">
          {routes
            ? `${routes.length} 组 · ${routes.reduce((n, r) => n + r.requests, 0)} 条样本 · 按后端 P95 降序`
            : "未提供汇总"}
        </p>
        <DataTable
          headers={["类别", "方法", "路由模板", "样本数", "失败", "中断", "平均", "P95", "最大"]}
          empty={
            !routes
              ? "当前后端未提供接口汇总，请更新后端后刷新。"
              : !routes.length
                ? "当前类别暂无已结束的请求样本。"
                : undefined
          }
        >
          {routes?.map((r) => (
            <TableRow key={`${r.category}:${r.method}:${r.route}`}>
              <TableCell>{categories[r.category]}</TableCell>
              <TableCell>{r.method}</TableCell>
              <TableCell>
                <code>{r.route}</code>
              </TableCell>
              <TableCell>{r.requests}</TableCell>
              <TableCell>{r.failed}</TableCell>
              <TableCell>{r.aborted}</TableCell>
              <TableCell>{r.averageMs.toFixed(1)} ms</TableCell>
              <TableCell>{ms(r.p95Ms)}</TableCell>
              <TableCell>{ms(r.maxMs)}</TableCell>
            </TableRow>
          ))}
        </DataTable>
      </Panel>
      <Panel
        title="最近请求明细"
        note="取连接包含等待和建连；数据库调用是驱动跨度，含事务控制，不是数据库 CPU 时间。两者可能重叠，并发累计可能大于 HTTP 耗时，不能相加减。仅累计请求结束前完成项；驱动失败与 HTTP 超时分别统计。"
      >
        <div className="filters">
          <Input
            aria-label="搜索路径、方法或请求 ID"
            placeholder="搜索路径、方法或请求 ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Choice
            label="响应状态"
            value={status}
            onChange={setStatus}
            options={{ all: "全部状态", failed: "失败 / 中断", success: "成功", "304": "304" }}
          />
          {category === "api" && (
            <Choice
              label="缓存状态"
              value={cache}
              onChange={setCache}
              options={{ all: "全部缓存状态", ...cacheNames }}
            />
          )}
        </div>
        <p className="muted my-3">{visible.length} 条 · 全类别合计保留最多 500 条</p>
        <DataTable
          headers={[
            "时间",
            "方法",
            "路径 / 请求 ID",
            "状态",
            "缓存",
            "耗时 / 数据库观测",
            "响应大小",
          ]}
          empty={
            !visible.length
              ? records.length
                ? "没有符合筛选条件的请求"
                : "暂无此类请求；开始阅读或调用接口后可查看。"
              : undefined
          }
        >
          {visible.map((r) => (
            <TableRow key={r.id}>
              <TableCell>{clock(r.requestedAt)}</TableCell>
              <TableCell>{r.method}</TableCell>
              <TableCell className="max-w-[28rem] whitespace-normal break-all" title={r.path}>
                <code>{readablePath(r.path)}</code>
                {r.requestId && <p className="muted">请求 ID：{r.requestId}</p>}
              </TableCell>
              <TableCell>
                <Badge
                  className="text-sm"
                  variant={r.aborted || r.status >= 400 ? "destructive" : "secondary"}
                >
                  {r.aborted ? "中断" : r.status}
                </Badge>
              </TableCell>
              <TableCell>
                {r.category === "api"
                  ? (cacheNames[r.cache] ?? r.cache)
                  : r.status === 304
                    ? "协商缓存"
                    : "—"}
              </TableCell>
              <TableCell>
                {ms(r.elapsedMs)}
                <ObservationLine label="取连接" value={r.databaseConnection} />
                <ObservationLine
                  label="数据库调用"
                  value={r.databaseQuery}
                  available={r.databaseQuery?.available === true}
                />
              </TableCell>
              <TableCell>{bytes(r.bytes)}</TableCell>
            </TableRow>
          ))}
        </DataTable>
      </Panel>
    </>
  );
}
