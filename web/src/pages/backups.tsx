import { useState } from "react";

import { Panel } from "@/components/workbench";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Comparison } from "@/components/page-comparison";
import { useQueue } from "@/components/transfer";
import { bytes, request } from "@/lib/browser-import";
import type { ChapterBackup, DiskChapter } from "../../types";
export function BackupPanel() {
  const q = useQueue();
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [preview, show] = useState<{
    item: ChapterBackup;
    disk?: DiskChapter;
    backup: DiskChapter;
  }>();
  async function view(item: ChapterBackup, restore: boolean) {
    setBusy(true);
    try {
      const current = await request(q.token, { action: "inspect", name: item.name });
      const disk = current.disk?.find((c) => c.name === item.chapter);
      if (restore) {
        if (!disk) throw Error("当前章节不存在，请先核对书库");
        if (
          !window.confirm(
            "先备份现有章节，再将《" +
              item.name +
              "》的 " +
              item.chapter +
              " 恢复到 " +
              new Date(item.createdAt).toLocaleString() +
              "？",
          )
        )
          return;
        await q.command({ action: "restore", id: item.id, replace: disk.stamp, confirmed: true });
        setNotice("恢复已加入队列");
      } else {
        const saved = await request(q.token, { action: "backup", id: item.id });
        if (saved.disk?.[0]) show({ backup: saved.disk[0], disk, item });
      }
    } catch (e) {
      q.fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!window.confirm("永久删除所选 " + ids.length + " 份章节备份？此操作无法撤销。")) return;
    setBusy(true);
    try {
      await q.command({ action: "delete", ids, confirmed: true });
      setIds([]);
      setNotice("已删除所选备份");
    } catch (e) {
      q.fail(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Panel
        id="backups"
        title="章节备份"
        action={
          ids.length ? (
            <Button variant="outline" disabled={busy} onClick={() => void remove()}>
              删除所选 ({ids.length})
            </Button>
          ) : (
            <span className="muted">
              {q.backups.length} 份 · {bytes(q.backups.reduce((n, b) => n + b.bytes, 0))}
            </span>
          )
        }
      >
        {notice && <output className="muted">{notice}</output>}
        {!q.backups.length && (
          <p className="py-10 text-center muted">
            暂无章节备份
            <br />
            替换或恢复章节前会自动备份
          </p>
        )}
        <div className="divide-y">
          {q.backups.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center gap-3 py-3">
              <Checkbox
                aria-label={"选择 " + b.name + b.chapter}
                checked={ids.includes(b.id)}
                onCheckedChange={(v) =>
                  setIds(v === true ? [...ids, b.id] : ids.filter((id) => id !== b.id))
                }
              />
              <div className="min-w-0 flex-[1_1_140px]">
                <p className="break-all">
                  {b.name} · {b.chapter}
                </p>
                <p className="muted">
                  {new Date(b.createdAt).toLocaleString()} · {b.count} 张 · {bytes(b.bytes)}
                </p>
              </div>
              <Button variant="outline" disabled={busy} onClick={() => void view(b, false)}>
                对比
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => void view(b, true)}>
                恢复
              </Button>
            </div>
          ))}
        </div>
      </Panel>
      {preview && (
        <Comparison
          data={{
            name: preview.item.name,
            chapter: preview.item.chapter,
            files: preview.backup.files,
            backup: preview.item.id,
            old: preview.disk,
          }}
          close={() => show(undefined)}
        />
      )}
    </>
  );
}
