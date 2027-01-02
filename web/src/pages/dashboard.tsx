import { CacheControl } from "@/components/cache-control";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ArrowDown,
  Library,
  Activity,
  CircleAlert,
  Image,
  Timer,
  HardDriveDownload,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { RadioGroup } from "radix-ui";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { Choice, DataTable, DetailRow, Metric, Panel, MonitorHeader } from "@/components/workbench";
import { Trend } from "@/components/trend";
import {
  bytes,
  cacheNames,
  categories,
  clock,
  matchesRequest,
  ms,
  num,
  pct,
  queryValue,
  readablePath,
  requestPage,
  requestLink,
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

// 分批部署时，旧快照可能包含当前看板未展示的类别。
function dashboardData(data: Dashboard): Dashboard {
  const { traffic } = data;
  const { api, image } = traffic.totals;
  const visible = (row: { category: Category }) =>
    row.category === "api" || row.category === "image";
  return {
    ...data,
    traffic: {
      ...traffic,
      totals: { api, image },
      total: api.requests + image.requests,
      records: traffic.records.filter(visible),
      routes: traffic.routes?.filter(visible),
    },
  };
}

export function DashboardPage({ requests = false }: { requests?: boolean }) {
  const poll = usePoll("/api/admin/dashboard", 1000, validDashboard);
  const data = poll.data && dashboardData(poll.data);
  return (
    <>
      <MonitorHeader poll={poll} />
      {data ? (
        <>
          {requests ? <Requests data={data} /> : <Overview data={data} />}
          <p className="muted">
            自 {new Date(data.traffic.startedAt).toLocaleString("zh-CN")}{" "}
            起累计，重启清空。仅保留最近 {data.traffic.limit} 条明细，监控轮询不计入统计。基础信息每
            15 秒更新。
          </p>
        </>
      ) : (
        <div className="metrics">
          {(requests
            ? ["HTTP 请求", "失败 / 中断", "平均响应耗时", "响应数据量"]
            : ["书库漫画", "HTTP 请求", "HTTP 异常", "原图请求"]
          ).map((label) => (
            <Metric loading={!poll.error} key={label} label={label} value="—" note="尚未获取数据" />
          ))}
        </div>
      )}
    </>
  );
}

function Overview({ data: { infrastructure: i, traffic: t, timestamp } }: { data: Dashboard }) {
  const totals = t.totals;
  const policy = i.cache ?? i.redisCache;
  const sqlite = i.storage?.engine === "sqlite";
  const httpTotal = Object.values(totals).reduce((n, value) => n + value.requests, 0);
  const httpFailed = Object.values(totals).reduce((n, value) => n + value.failed, 0);
  const errors = t.records
    .filter((r) => r.aborted || r.status >= 400)
    .map((r) => ({
      key: `http-${r.id}`,
      type: categories[r.category],
      name: readablePath(r),
      result: r.aborted ? "连接中断" : String(r.status),
      at: r.requestedAt,
      href: requestLink(r),
    }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);
  return (
    <div className="overview-grid">
      <div className="metrics library-metrics">
        <Metric
          icon={Library}
          label="书库漫画"
          href="/library"
          value={num(i.library.comics)}
          note={`${num(i.library.chapters)} 章 · ${num(i.library.images)} 张`}
        />
        <Metric
          icon={Activity}
          label="HTTP 请求"
          value={num(httpTotal)}
          note="接口与原图合计"
          href="/requests?category=all"
        />
        <Metric
          icon={CircleAlert}
          label="HTTP 异常"
          value={num(httpFailed)}
          note="失败状态或连接中断"
          href="/requests?category=all&status=failed#records"
        />
        <Metric
          icon={Image}
          label="原图请求"
          value={num(totals.image.requests)}
          note="已计入 HTTP 总数"
          href="/requests?category=image"
        />
      </div>
      <div className="insights">
        <Panel title="HTTP 请求趋势" action={<span className="muted">最近 15 分钟</span>}>
          <Trend records={t.records} timestamp={timestamp} stacked />
        </Panel>
        <Panel
          title="运行状态"
          action={
            <Link to="/maintenance" className="quick-action">
              管理书库 <ArrowUpRight size={16} />
            </Link>
          }
        >
          <div className="service-grid">
            {[
              ["后台服务", "在线"],
              [
                sqlite ? "SQLite" : "数据库",
                i.library.status !== "ready" ? "不可用" : i.storage?.readOnly ? "只读" : "可用",
              ],
              i.cache
                ? ["内存缓存", `${num(i.cache.entries)} / ${num(i.cache.limit)} 条`]
                : ["外部缓存", String(i.redis) === "ready" ? "已连接" : "不可用"],
              ["章节缓存", cacheAvailabilityLabel(policy?.chapter)],
              ["接口缓存", cacheAvailabilityLabel(policy?.api)],
            ].map(([label, value]) => (
              <div key={label} className="service-item">
                <span>{label}</span>
                <Badge variant="secondary" className="text-sm">
                  {value}
                </Badge>
              </div>
            ))}
          </div>
          {(policy?.chapter === "disabled" || policy?.api === "disabled") && (
            <p className="muted mt-4">
              缓存已停用，后续请求将直接查询数据库。请检查维护日志，排除故障后重启后端。
            </p>
          )}
        </Panel>
      </div>
      <Panel
        title="近期异常"
        action={
          <Link className="quick-action" to="/requests?category=all&status=failed#records">
            排查异常 <ArrowUpRight size={16} />
          </Link>
        }
        note="最多显示 6 条失败或中断请求"
      >
        <DataTable
          headers={["类别", "请求", "结果", "时间"]}
          empty={!errors.length ? "目前没有异常记录" : undefined}
        >
          {errors.map((r) => (
            <TableRow key={r.key}>
              <TableCell>{r.type}</TableCell>
              <TableCell>
                <Link
                  className="text-primary break-all whitespace-normal hover:underline"
                  to={r.href}
                  title={r.name}
                >
                  {r.name}
                </Link>
              </TableCell>
              <TableCell>
                <Badge variant="destructive">{r.result}</Badge>
              </TableCell>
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

function focusRecords() {
  const panel = document.getElementById("records");
  panel?.focus({ preventScroll: true });
  panel?.scrollIntoView();
}

function Requests({ data }: { data: Dashboard }) {
  const [category, setCategory] = useState(() =>
    queryValue("category", Object.keys(categories), "api"),
  );
  const [search, setSearch] = useState(
    () => new URLSearchParams(location.search).get("requestId") ?? "",
  );
  const [current, setCurrent] = useState(1);
  useEffect(() => {
    if (location.hash === "#records") focusRecords();
  }, []);
  const [status, setStatus] = useState(() =>
    queryValue("status", ["failed", "success", "304"], "all"),
  );
  const [cache, setCache] = useState(() => queryValue("cache", Object.keys(cacheNames), "all"));
  const { traffic: t } = data;
  const policy = data.infrastructure.cache;
  const recent = policy?.lastClear;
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
  const visible = records
    .map((r) => ({ ...r, displayPath: readablePath(r) }))
    .filter(
      (r) =>
        matchesRequest(r, search, r.displayPath) &&
        (status === "all" ||
          (status === "failed" && (r.aborted || r.status >= 400)) ||
          (status === "success" && !r.aborted && r.status >= 200 && r.status < 400) ||
          (status === "304" && r.status === 304)) &&
        (category !== "api" || cache === "all" || r.cache === cache),
    );
  const { page, pages, rows } = requestPage(visible, current);
  return (
    <>
      <div className="tool-row">
        <RadioGroup.Root
          className="segments request-categories"
          aria-label="请求类别"
          value={category}
          onValueChange={(v) => {
            setCategory(v);
            setCache("all");
            setCurrent(1);
          }}
        >
          {Object.entries(categories).map(([key, label]) => (
            <RadioGroup.Item key={key} value={key}>
              {label}
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
        <Button variant="outline" onClick={focusRecords}>
          <ArrowDown />
          查看明细
        </Button>
      </div>
      <div className="metrics">
        <Metric
          icon={Activity}
          label="HTTP 请求"
          value={num(total.requests)}
          note={`本次运行 · ${categories[category as keyof typeof categories]}`}
        />
        <Metric
          icon={CircleAlert}
          label="失败 / 中断"
          value={num(total.failed)}
          note="包含 4xx、5xx 与连接中断"
        />
        <Metric
          icon={Timer}
          label="平均响应耗时"
          value={ms(total.requests ? total.elapsedMs / total.requests : null)}
          note="本次运行 · 含排队等待"
        />
        <Metric
          icon={HardDriveDownload}
          label="响应数据量"
          value={bytes(total.bytes)}
          note={
            total.unknownBytes
              ? `${total.unknownBytes} 次响应未计入 · 仅统计内容`
              : "仅统计返回内容"
          }
        />
      </div>
      <div className="insights">
        <Panel title="HTTP 请求趋势" action={<span className="muted">最近 15 分钟</span>}>
          <Trend records={records} timestamp={data.timestamp} />
        </Panel>
        <Panel
          title="缓存详情"
          action={
            policy && "lastClear" in policy ? (
              <CacheControl readOnly={data.infrastructure.storage.readOnly} />
            ) : undefined
          }
        >
          {policy && (
            <>
              <DetailRow
                label="接口 / 章节"
                value={
                  cacheAvailabilityLabel(policy.api) +
                  " / " +
                  cacheAvailabilityLabel(policy.chapter)
                }
                note={`${policy.entries} / ${policy.limit} 条 · 每条上限 ${bytes(policy.maxEntryBytes)}`}
              />
              {"lastClear" in policy && (
                <DetailRow
                  label="最近手动清理"
                  value={
                    recent
                      ? { cleared: "已清理", failed: "未完成", disabled: "缓存已停用" }[
                          recent.status
                        ]
                      : "暂无"
                  }
                  note={recent ? new Date(recent.at).toLocaleString() : "本次运行"}
                />
              )}
            </>
          )}
          {category === "all" ? (
            <>
              <DetailRow
                label="按链路观察"
                value="普通接口 / 原图"
                note="选择分类查看对应缓存；两类缓存不能合成统一命中率"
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
                label={data.infrastructure.cache ? "内存缓存命中率" : "接口缓存命中率"}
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
          ) : (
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
          )}
        </Panel>
      </div>
      <Panel
        title="接口耗时汇总"
        note="汇总全局最近 500 条已结束请求，含失败和中断，仅按类别筛选。排除后台、健康和就绪检查的 GET 请求。"
        action={
          <span className="muted">
            {routes
              ? `${routes.length} 组 · ${routes.reduce((n, r) => n + r.requests, 0)} 条样本 · P95 降序`
              : "未提供汇总"}
          </span>
        }
      >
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
        <p className="muted mt-3">
          耗时从小到大排序后，P95 取第 ⌈样本数 × 95%⌉ 项。样本较少时仅供参考。
        </p>
      </Panel>
      <Panel
        id="records"
        title="最近请求明细"
        action={<span className="muted">匹配 {visible.length} 条</span>}
        note={
          data.infrastructure.storage?.engine === "sqlite"
            ? "统计请求结束前完成的 SQLite 语句调用，包含缓存代际查询和锁等待。同步执行，无连接池。"
            : "统计请求结束前完成的取连接和数据库调用。两者可能重叠，不能直接相加。"
        }
      >
        <div className="filters">
          <Input
            aria-label="搜索路径、方法或请求 ID"
            placeholder="搜索路径、方法或请求 ID"
            value={search}
            type="search"
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrent(1);
            }}
          />
          <Choice
            label="响应状态"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setCurrent(1);
            }}
            options={{ all: "全部状态", failed: "失败 / 中断", success: "成功", "304": "304" }}
          />
          {category === "api" && (
            <Choice
              label="缓存状态"
              value={cache}
              onChange={(v) => {
                setCache(v);
                setCurrent(1);
              }}
              options={{ all: "全部缓存状态", ...cacheNames }}
            />
          )}
          <Button
            variant="outline"
            disabled={!search && status === "all" && cache === "all"}
            onClick={() => {
              setSearch("");
              setStatus("all");
              setCache("all");
              setCurrent(1);
            }}
          >
            <RotateCcw />
            重置筛选
          </Button>
        </div>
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
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>{clock(r.requestedAt)}</TableCell>
              <TableCell>{r.method}</TableCell>
              <TableCell
                className="max-w-[28rem] whitespace-normal break-all"
                title={r.displayPath}
              >
                <code>{r.displayPath}</code>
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
                {r.databaseConnection?.available !== false && (
                  <ObservationLine label="取连接" value={r.databaseConnection} />
                )}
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
        {pages > 1 && (
          <nav className="pagination" aria-label="明细翻页">
            <Button
              variant="outline"
              disabled={page === 1}
              onClick={() => {
                setCurrent(page - 1);
                focusRecords();
              }}
            >
              <ChevronLeft />
              上一页
            </Button>
            <span className="muted">
              {page} / {pages}
            </span>
            <Button
              variant="outline"
              disabled={page === pages}
              onClick={() => {
                setCurrent(page + 1);
                focusRecords();
              }}
            >
              下一页
              <ChevronRight />
            </Button>
          </nav>
        )}
      </Panel>
    </>
  );
}
