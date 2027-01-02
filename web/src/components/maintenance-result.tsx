import { useState } from "react";
import { Link } from "react-router-dom";
import { Choice } from "./workbench";
import { Input } from "./ui/input";
import type { HealthResult } from "../../types";
import type { MaintenanceJob as Job } from "../../types";
import { stages } from "@/lib/maintenance";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const databaseLabels = {
  "not-started": "未开始",
  "partial-or-unknown": "可能已有部分写入，范围待核对",
  completed: "已完成",
};
const cacheLabels = {
  "not-started": "未开始",
  unknown: "结果待核对",
  cleared: "已失效",
  skipped: "已跳过，请检查写权限和数据库状态",
};
export function MaintenanceResult({ job }: { job: Job }) {
  if (job.operation === "clear-cache")
    return job.status === "succeeded" ? <p>缓存已清理，后续请求将重新加载。</p> : null;
  if (job.operation === "database") return <p className="break-all">{job.result?.message}</p>;
  if (!job.result || job.operation === "review" || job.operation === "apply-review") return null;
  if (job.operation === "preview-import")
    return (
      <p className="mt-3">
        共 {job.result.total} 项，当前预览 {job.result.items.length} 项。
      </p>
    );
  if (job.operation === "import-selected")
    return (
      <ul className="mt-3 space-y-1">
        {job.result.items.map((item, index) => (
          <li key={index} className="break-all">
            {item.name} · {item.ok ? "成功" : item.reason || "失败，请重新扫描"}
          </li>
        ))}
      </ul>
    );
  if (job.operation === "library-health") return <HealthReport key={job.id} result={job.result} />;
  if (job.operation === "sync")
    return (
      <div className="mt-4 space-y-3">
        <p>
          同步状态：{job.result.status === "success" ? "成功" : "失败"}；最后阶段：
          {stages[job.result.stage]}。
        </p>
        <p>
          数据库：{databaseLabels[job.result.database]}；子进程缓存：{cacheLabels[job.result.cache]}
          ；扫描漫画：
          {job.result.scannedComics ?? "未完成"}。
        </p>
        <p className="muted">失败时已提交的更新不会自动回滚，主服务缓存状态单独显示。</p>
      </div>
    );
  if (job.operation === "fix-chapter-order")
    return (
      <div className="mt-4 space-y-3">
        <p>
          修复封面的漫画：{job.result.comicsFixed}；修复章节：{job.result.chaptersFixed}。
        </p>
        <p>数据库已完成；子进程缓存：{cacheLabels[job.result.cache]}。</p>
      </div>
    );
  const actions = {
    move: "迁入 original",
    "remove-empty-directory": "移除空目录",
    "group-images": "归入章节",
    conflict: "目录冲突",
    skip: "已有章节，跳过",
    error: "目录检查失败",
  };
  const rows =
    job.operation === "preview-missing"
      ? job.result.candidates.map((row) => ({
          first: row.title,
          second: `${row.author ?? "未知"} / ${row.id}`,
        }))
      : job.result.items.map((row) => ({
          first: `${actions[row.action]}：${row.source}`,
          second: `${row.target ?? "—"}${row.count ? `（${row.count}张）` : ""}`,
        }));
  return (
    <div className="mt-4 space-y-3">
      {job.operation === "preview-missing" ? (
        <>
          <p>
            扫描漫画：{job.result.scannedComics}，新增缺失候选：{job.result.candidateCount}。
          </p>
          <p>
            {job.result.missingGuard.blocked
              ? "数量保护已阻止标记，请先检查漫画库挂载和目录完整性。"
              : "数量未超过保护阈值；这不代表扫描一定完整。"}
          </p>
          <p className="muted break-all">候选校验码：{job.result.confirmation}</p>
        </>
      ) : (
        <p>
          检查目录：{job.result.directories}，冲突或错误：{job.result.issues}，建议项：
          {job.result.totalItems}。
        </p>
      )}
      <p className="muted">
        {job.result.truncated ? "结果仅展示前200项，未展示内容仍计入总数。" : "已展示全部候选项。"}
        名称和路径可能缩短显示。
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{job.operation === "preview-missing" ? "漫画" : "建议"}</TableHead>
            <TableHead>{job.operation === "preview-missing" ? "作者 / ID" : "目标"}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={index}>
              <TableCell className="break-all">{row.first}</TableCell>
              <TableCell className="break-all">{row.second}</TableCell>
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={2}>没有候选项</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
function HealthReport({ result }: { result: HealthResult }) {
  const [kind, filter] = useState("all");
  const [query, search] = useState("");
  const items = result.items.filter(
    (item) =>
      (kind === "all" || item.kind === kind) &&
      item.file.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="mt-4 space-y-3">
      <p>
        已检查 {result.images} 张图片，共 {result.total} 项需核对
        {result.truncated ? "，仅展示 " + result.items.length + " 项样例" : ""}。
      </p>
      {result.total > 0 && (
        <>
          <p className="muted">{result.groups.map((g) => g.kind + " " + g.count).join(" · ")}</p>
          <div className="flex flex-wrap gap-2">
            <Choice
              label="异常类型"
              value={kind}
              onChange={filter}
              options={{
                all: "全部类型",
                ...Object.fromEntries(result.groups.map((g) => [g.kind, g.kind + " · " + g.count])),
              }}
            />
            <Input
              className="min-w-36 flex-1"
              aria-label="在检查结果中查找"
              placeholder="筛选已展示的漫画或路径"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          {!items.length ? (
            <p>当前样例没有匹配结果。</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>类型</TableHead>
                  <TableHead>位置</TableHead>
                  <TableHead>处理建议</TableHead>
                  <TableHead>核对</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, i) => (
                  <TableRow key={i}>
                    <TableCell>{item.kind}</TableCell>
                    <TableCell className="break-all whitespace-normal">{item.file}</TableCell>
                    <TableCell className="whitespace-normal">{item.advice}</TableCell>
                    <TableCell>
                      <Link
                        target="_blank"
                        rel="noopener"
                        className="underline"
                        to={
                          "/library?keyword=" +
                          encodeURIComponent(item.file.split("/")[0].replace(/^\[[^\]]+\]\s*/, ""))
                        }
                      >
                        查找漫画
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </>
      )}
    </div>
  );
}
