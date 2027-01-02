import { useCallback, useState } from "react";
import { Folder } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Panel } from "@/components/workbench";
import type { ImportLocation, ImportPreview, MaintenanceInput, SelectedImport } from "../../types";

const lastKey = "comic.import.source.v1";
type PreviewInput = Extract<MaintenanceInput, { operation: "preview-import" }>;
type ImportInput = Extract<MaintenanceInput, { operation: "import-selected" }>;
type Props = { disabled: boolean; submit: (input: PreviewInput) => void };
const statusLabels = {
  new: "新漫画",
  append: "追加章节",
  same: "已入库",
  index: "补录索引",
  restore: "恢复漫画",
  blocked: "需核对",
};
const selectable = (item: ImportPreview["items"][number]) =>
  item.status !== "same" && item.status !== "blocked";
export function formatBytes(n: number) {
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KiB";
  return (n / 1024 / 1024).toFixed(1) + " MiB";
}
function readLast(): ImportLocation | null | false {
  try {
    const value = JSON.parse(localStorage.getItem(lastKey) ?? "null");
    if (value === false) return false;
    if (
      value &&
      Array.isArray(value.trail) &&
      value.trail.length > 0 &&
      value.trail.length <= 12 &&
      value.trail.every((v: unknown) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v)) &&
      (value.mode === "batch" || value.mode === "book")
    )
      return { mode: value.mode, trail: value.trail, offset: 0 };
  } catch {
    /* 浏览器可禁用本地存储 */
  }
  return null;
}

export function useImportPreference() {
  const [last, setLast] = useState(readLast);
  const remember = last !== false;
  const [localError, setLocalError] = useState(false);
  const save = useCallback((location: ImportLocation | null | false) => {
    setLast(location);
    try {
      if (location !== null) localStorage.setItem(lastKey, JSON.stringify(location));
      else localStorage.removeItem(lastKey);
      setLocalError(false);
    } catch {
      setLocalError(true);
    }
  }, []);
  const rememberScan = useCallback(
    (v: ImportLocation) => {
      if (remember && v.mode !== "browse") save({ mode: v.mode, trail: v.trail, offset: 0 });
    },
    [remember, save],
  );
  return {
    last,
    localError,
    remember,
    toggle: (value: boolean) => save(value ? null : false),
    rememberScan,
  };
}

export function ImportPanel({
  disabled,
  submit,
  preference,
  pick,
  picking,
  message,
  busy,
  rootId,
  connected,
}: Props & {
  preference: ReturnType<typeof useImportPreference>;
  pick: () => void;
  picking: boolean;
  message: string;
  busy: boolean;
  rootId?: string;
  connected: boolean;
}) {
  const { last, localError, remember, toggle } = preference;
  const canPick = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  return (
    <Panel
      title="导入漫画"
      action={
        <div className="flex flex-wrap gap-2">
          {canPick && (
            <Button disabled={busy} onClick={pick}>
              {picking ? "等待选择…" : "选择目录"}
            </Button>
          )}
          {connected && !rootId && (
            <Button
              disabled={disabled}
              variant={canPick ? "outline" : "default"}
              onClick={() =>
                submit({ operation: "preview-import", mode: "browse", trail: [], offset: 0 })
              }
            >
              预设目录
            </Button>
          )}
          {last && connected && (!rootId || last.trail[0] === rootId) && (
            <Button
              disabled={disabled}
              onClick={() => submit({ ...last, operation: "preview-import" })}
            >
              扫描上次目录
            </Button>
          )}
        </div>
      }
    >
      <p>
        {canPick
          ? "在 Windows 弹窗中选择下载目录或单本漫画目录。"
          : "请先连接维护服务使用预设目录，或在后端电脑通过 localhost 打开此页手动选择。"}
        先预览，再勾选确认复制到正式书库，保留原文件。
      </p>
      {picking && <output className="block">请在后端电脑弹出的窗口中选择目录，或取消返回。</output>}
      {message && <output className="block">{message}</output>}
      <Label className="mt-3">
        <Checkbox checked={remember} onCheckedChange={(v) => toggle(v === true)} />
        记住上次扫描的目录
      </Label>
      {localError && <p role="alert">浏览器未能更新目录偏好。</p>}
    </Panel>
  );
}

export function ImportPreviewList({
  data,
  previewId,
  disabled,
  submit,
  confirm,
  local,
}: Props & {
  data: ImportPreview;
  previewId: string;
  confirm: (input: ImportInput) => void;
  local: boolean;
}) {
  const [selection, setSelection] = useState<string[]>([]);
  const { mode, trail, offset, folders, items, total } = data;
  const available = items.filter(selectable);
  const selected = available.filter((item) => selection.includes(item.id));
  const pageLength = folders.length + items.length;
  const browse = (trail: string[]) =>
    submit({ operation: "preview-import", mode: "browse", trail, offset: 0 });
  const scan = (mode: ImportLocation["mode"], offset = 0) =>
    submit({ operation: "preview-import", trail, mode, offset });
  const all = available.length > 0 && available.length === selected.length;
  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {trail.length > 0 && !(local && mode === "browse" && trail.length === 1) && (
          <Button
            disabled={disabled}
            variant="outline"
            onClick={() => browse(mode === "browse" ? trail.slice(0, -1) : trail)}
          >
            返回目录
          </Button>
        )}
        <strong className="break-all">{data.label}</strong>
        {total > 0 && (
          <span className="muted">
            第 {offset + 1}–{offset + pageLength} 项，共 {total} 项
          </span>
        )}
      </div>
      {mode === "browse" ? (
        <>
          {trail.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={disabled || !folders.length} onClick={() => scan("batch")}>
                批量扫描子目录
              </Button>
              <Button disabled={disabled} variant="outline" onClick={() => scan("book")}>
                按单本扫描当前目录
              </Button>
            </div>
          )}
          {trail.length > 0 && (
            <p className="muted">
              {folders.length
                ? "下载目录用批量扫描。若已进入一本漫画的目录，请按单本扫描。"
                : "如果这是漫画目录，请按单本扫描。"}
            </p>
          )}
          {folders.length ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {folders.map((folder) => (
                <Button
                  className="h-auto justify-start whitespace-normal text-left"
                  key={folder.id}
                  disabled={disabled || trail.length >= 12}
                  variant="outline"
                  onClick={() => browse([...trail, folder.id])}
                >
                  <Folder aria-hidden="true" />
                  <span className="min-w-0 break-all">{folder.name}</span>
                </Button>
              ))}
            </div>
          ) : (
            <p>
              {trail.length
                ? "没有其他可浏览的子目录。"
                : "没有预设目录。可在后端电脑通过 localhost 打开此页手动选择，或配置 COMIC_IMPORT_ROOTS 后重启。"}
            </p>
          )}
        </>
      ) : (
        <>
          {items.length === 0 ? (
            <p>当前目录没有可扫描的漫画子目录。</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>
                  <Checkbox
                    disabled={disabled || !available.length}
                    checked={all ? true : selected.length ? "indeterminate" : false}
                    onCheckedChange={(v) =>
                      setSelection(v === true ? available.map((i) => i.id) : [])
                    }
                  />
                  全选本页可导入项
                </Label>
                <Button disabled={disabled} variant="outline" onClick={() => scan(mode, offset)}>
                  重新扫描
                </Button>
              </div>
              <div className="divide-y">
                {items.map((item) => (
                  <div key={item.id} className="flex items-start gap-3 py-3">
                    <Checkbox
                      className="mt-1"
                      disabled={disabled || !selectable(item)}
                      aria-label={"选择 " + item.name}
                      checked={selection.includes(item.id)}
                      onCheckedChange={(v) =>
                        setSelection((ids) =>
                          v === true ? [...ids, item.id] : ids.filter((id) => id !== item.id),
                        )
                      }
                    />
                    <div className="min-w-0 grow">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="break-all font-medium">{item.name}</span>
                        <span className="text-sm">
                          {statusLabels[item.status]}
                          {item.normalize && selectable(item) ? " · 复制时整理" : ""}
                        </span>
                      </div>
                      {item.reason ? (
                        <p className="text-sm text-destructive">{item.reason}</p>
                      ) : (
                        <p className="muted">
                          {item.chapters} 章 · {item.images} 张 · {formatBytes(item.bytes)}
                          {item.added > 0 && " · 待复制 " + item.added + " 章"}
                          {item.chapterNames.length > 0 && (
                            <span className="block break-all">
                              待复制章节　{item.chapterNames.join("、")}
                              {item.added > item.chapterNames.length ? " 等" : ""}
                            </span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  已选 {selected.length} 本 · 待复制{" "}
                  {formatBytes(selected.reduce((n, i) => n + i.copyBytes, 0))}
                </span>
                <Button
                  disabled={disabled || !selected.length}
                  onClick={() =>
                    confirm({
                      operation: "import-selected",
                      previewId,
                      selected: selected.map((i) => i.id),
                      confirmed: true,
                    })
                  }
                >
                  导入选中漫画
                </Button>
              </div>
            </>
          )}
        </>
      )}
      {(offset > 0 || offset + pageLength < total) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            disabled={disabled || offset === 0}
            onClick={() => scan(mode, offset - 40)}
          >
            上一页
          </Button>
          <Button
            variant="outline"
            disabled={disabled || offset + pageLength >= total}
            onClick={() => scan(mode, offset + pageLength)}
          >
            下一页
          </Button>
          {mode === "batch" && <span className="muted">切换页面不保留勾选，请分批导入。</span>}
        </div>
      )}
    </div>
  );
}

export function ImportedBooks({ data, disabled, submit }: Props & { data: SelectedImport }) {
  const done = data.items.filter((i) => i.ok).length;
  return (
    <div className="mt-4 space-y-3">
      <p>
        成功 {done} 本，失败 {data.items.length - done} 本。下载原件已保留。
      </p>
      {data.items.map((item) => (
        <div className="break-all" key={item.name}>
          {item.name} · {item.ok ? "已入库" : item.reason} · 已复制 {formatBytes(item.copied)}
        </div>
      ))}
      <Button
        variant="outline"
        disabled={disabled}
        onClick={() =>
          submit({
            operation: "preview-import",
            mode: data.mode,
            trail: data.trail,
            offset: data.offset,
          })
        }
      >
        {done === data.items.length ? "重新核对目录" : "重新扫描并补录"}
      </Button>
    </div>
  );
}
