import { useEffect, useState, useRef } from "react";
import type { DatabaseInput, DatabaseResult } from "../../types";
import { Button } from "./ui/button";
import { Panel } from "./workbench";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./ui/dialog";
import { bytes } from "@/lib/browser-import";
import { apiFetch } from "@/lib/api-fetch";
import { MaintenanceUnauthorized } from "@/lib/maintenance";
import type { Session } from "./report";
type FileInfo = DatabaseResult["files"][number];
const target = ({ id, stamp }: FileInfo) => ({ id, stamp });
export function SnapshotPanel({
  session,
  data,
  disabled,
  run,
  checked,
}: {
  session: Session;
  data: DatabaseResult | null;
  disabled: boolean;
  run: (c: DatabaseInput["command"]) => void;
  checked: string;
}) {
  const [selected, setSelected] = useState<FileInfo[]>([]);
  const [confirm, show] = useState<"backup" | "delete" | null>(null);
  const [error, setError] = useState(""),
    [downloading, setDownloading] = useState("");
  const current = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      current.current?.abort();
    },
    [],
  );
  async function download(file: FileInfo) {
    const ctrl = new AbortController();
    current.current = ctrl;
    setDownloading(file.id);
    setError("");
    try {
      const res = await apiFetch(
        "/api/admin/maintenance/backups/" + file.id + "?stamp=" + file.stamp,
        {
          headers: { Authorization: "Bearer " + session.token },
          signal: ctrl.signal,
          cache: "no-store",
          redirect: "error",
        },
      );
      if (res.status === 401) throw new MaintenanceUnauthorized("维护凭据已失效");
      if (!res.ok || !res.headers.get("Content-Type")?.startsWith("application/octet-stream"))
        throw Error();
      const blob = await res.blob();
      if (blob.size !== file.bytes) throw Error();
      if (ctrl.signal.aborted) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "comic-" + file.id + ".db";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (e instanceof MaintenanceUnauthorized) session.unauthorized(e);
      else setError("下载失败，请刷新列表并重试。");
    } finally {
      setDownloading("");
    }
  }
  const locked = disabled || !!downloading;
  return (
    <Panel
      title="SQLite"
      action={
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={locked}
            variant="outline"
            onClick={() => run({ action: "list", page: 1 })}
          >
            刷新列表
          </Button>
          <Button disabled={locked} variant="outline" onClick={() => run({ action: "check" })}>
            检查数据库
          </Button>
          <Button disabled={locked || !data || data.readOnly} onClick={() => show("backup")}>
            创建备份
          </Button>
        </div>
      }
    >
      <p className="muted">
        仅备份数据库，不包含漫画原图。章节替换备份在导入页。恢复需停写并离线切换到新文件。
      </p>
      {error && <p role="alert">{error}</p>}
      {data ? (
        <div className="space-y-3 mt-3">
          <p>
            SQLite {data.sqlite} · 主文件 {bytes(data.bytes)} · {data.readOnly ? "只读" : "可写"} ·
            结构版本 {data.schema}
          </p>
          <p className="muted">
            最近检查 {checked || "本次连接尚未检查"} · 共 {data.total} 份快照
          </p>
          <output className="block break-all">{data.message}</output>
          {!!selected.length && (
            <Button
              variant="destructive"
              disabled={locked || data.readOnly}
              onClick={() => show("delete")}
            >
              删除已选 {selected.length} 份
            </Button>
          )}
          {data.files.map((f) => (
            <div key={f.id} className="tool-row border-t pt-3">
              <label className="flex items-center gap-2 break-all text-sm">
                <input
                  type="checkbox"
                  disabled={locked || data.readOnly}
                  checked={selected.includes(f)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked ? [...selected, f] : selected.filter((item) => item !== f),
                    )
                  }
                />
                <span>
                  {new Date(f.createdAt).toLocaleString()} · {bytes(f.bytes)}
                  <br />
                  {f.id}.db
                </span>
              </label>
              <div className="flex gap-2 flex-wrap">
                <Button
                  disabled={locked}
                  variant="outline"
                  onClick={() => run({ action: "verify", target: target(f) })}
                >
                  校验
                </Button>
                <Button disabled={locked} variant="outline" onClick={() => void download(f)}>
                  {downloading === f.id ? "下载中…" : "下载"}
                </Button>
              </div>
            </div>
          ))}
          {data.total > 25 && (
            <div className="pagination">
              <Button
                disabled={locked || data.page === 1}
                onClick={() => run({ action: "list", page: data.page - 1 })}
              >
                上一页
              </Button>
              {data.page} / {Math.ceil(data.total / 25)}
              <Button
                disabled={locked || data.page * 25 >= data.total}
                onClick={() => run({ action: "list", page: data.page + 1 })}
              >
                下一页
              </Button>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-3">连接后点击「刷新列表」查看数据库信息和已有备份。</p>
      )}
      <Dialog
        open={!!confirm}
        onOpenChange={(v) => {
          if (!v) show(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === "delete" ? "永久删除 " + selected.length + " 份快照" : "创建一致性快照"}
            </DialogTitle>
            <DialogDescription>
              {confirm === "delete"
                ? "仅删除下列数据库备份，操作无法撤销。"
                : "在服务端保存独立数据库文件并验证完整性，不包含漫画原图。"}
            </DialogDescription>
          </DialogHeader>
          {confirm === "delete" &&
            selected.map((f) => (
              <p className="break-all text-sm" key={f.id}>
                {f.id}.db · {bytes(f.bytes)}
              </p>
            ))}
          <DialogFooter>
            <Button variant="outline" onClick={() => show(null)}>
              取消
            </Button>
            <Button
              variant={confirm === "delete" ? "destructive" : "default"}
              disabled={locked}
              onClick={() => {
                if (confirm)
                  run(
                    confirm === "delete"
                      ? { action: "delete", confirmed: true, targets: selected.map(target) }
                      : { action: "backup", confirmed: true },
                  );
                show(null);
              }}
            >
              确认执行
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
