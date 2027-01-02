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

export function MaintenanceResult({ job }: { job: Job }) {
  if (!job.result || job.operation === "preview-import" || job.operation === "import-selected")
    return null;
  if (job.operation === "library-health")
    return (
      <div className="mt-4 space-y-3">
        <p>
          已检查 {job.result.images} 张图片，共 {job.result.total} 项需核对
          {job.result.truncated ? `，仅展示 ${job.result.items.length} 项样例` : ""}。
        </p>
        <p className="muted">{job.result.groups.map((g) => g.kind + " " + g.count).join(" · ")}</p>
        {job.result.total > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>类型</TableHead>
                <TableHead>位置</TableHead>
                <TableHead>处理建议</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {job.result.items.map((item, i) => (
                <TableRow key={i}>
                  <TableCell>{item.kind}</TableCell>
                  <TableCell className="break-all whitespace-normal">{item.file}</TableCell>
                  <TableCell>{item.advice}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    );
  if (job.operation === "sync")
    return (
      <div className="mt-4 space-y-3">
        <p>
          同步状态：{job.result.status === "success" ? "成功" : "失败"}；最后阶段：
          {stages[job.result.stage]}。
        </p>
        <p>
          数据库：{job.result.database}；子进程缓存：{job.result.cache}；扫描漫画：
          {job.result.scannedComics ?? "未完成"}；耗时：{job.result.durationMs} ms。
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
        <p>数据库已完成；子进程缓存：{job.result.cache}。</p>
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
