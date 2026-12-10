import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Choice } from "@/components/workbench";
import { kindNames, ms, statusNames, type UpscaleRecord } from "@/lib/monitor";

export function safeImageUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value, location.origin);
    if (
      url.origin !== location.origin ||
      url.username ||
      url.password ||
      (!url.pathname.startsWith("/static/") &&
        !url.pathname.startsWith("/api/super-resolution/files/"))
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

// 由记录及 URL 组成的 key 挂载新实例，旧图事件只能影响已卸载的预览。
export type PreviewPreferences = { mode: string; split: number; zoom: string };

export function ImagePreview({
  record,
  preferences,
  onPreferencesChange,
}: {
  record: UpscaleRecord;
  preferences: PreviewPreferences;
  onPreferencesChange: (value: PreviewPreferences) => void;
}) {
  const original = safeImageUrl(record.originalUrl);
  const enhanced = record.status === "ready" ? safeImageUrl(record.url) : null;
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [available, setAvailable] = useState(false);
  const [originalError, setOriginalError] = useState(false);
  const [enhancedError, setEnhancedError] = useState(false);
  const { mode, split, zoom } = preferences;
  const setMode = (mode: string) => onPreferencesChange({ ...preferences, mode });
  const setSplit = (split: number) => onPreferencesChange({ ...preferences, split });
  const setZoom = (zoom: string) => onPreferencesChange({ ...preferences, zoom });
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const canvas = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLImageElement>(null);
  const enhancedImage = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setBounds({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const width = natural.width
    ? zoom === "fit"
      ? Math.max(
          1,
          Math.min(bounds.width - 32, ((bounds.height - 32) * natural.width) / natural.height),
        )
      : natural.width * Number(zoom)
    : 0;
  const height = natural.width ? (width * natural.height) / natural.width : 0;
  const canCompare = available && natural.width > 0 && !originalError;
  const showEnhanced = canCompare && mode !== "original";
  function drag(event: PointerEvent<HTMLButtonElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const rect = stage.current?.getBoundingClientRect();
    if (rect?.width)
      setSplit(Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100)));
  }
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold break-all">
          #{record.id} · {record.filename}
        </h2>
        <p className="muted mt-2">
          图片 {record.imageId} · {statusNames[record.status] ?? record.status} ·{" "}
          {kindNames[record.kind ?? ""] ?? "提交中"} · {ms(record.elapsedMs)} ·{" "}
          {record.width && record.height
            ? `${record.width} × ${record.height} → ${record.width * 2} × ${record.height * 2}`
            : "尺寸待确认"}
        </p>
      </div>
      <output className="block text-sm text-destructive">
        {!original
          ? "原图地址不可用"
          : originalError
            ? "原图无法加载，可能已替换或移除。"
            : enhancedError
              ? "超分图无法加载，缓存可能已清理；原图仍可查看。"
              : record.error ||
                (["queued", "running", "submitting"].includes(record.status)
                  ? "先显示原图，超分完成后自动提供对比。"
                  : "")}
      </output>
      <div className="flex flex-wrap gap-2">
        {[
          ["compare", "拖动对比"],
          ["original", "原图"],
          ["enhanced", "超分图"],
        ].map(([value, label]) => (
          <Button
            key={value}
            variant={mode === value ? "secondary" : "outline"}
            aria-pressed={mode === value}
            disabled={value !== "original" && !canCompare}
            onClick={() => setMode(value)}
          >
            {label}
          </Button>
        ))}
        <Choice
          label="缩放"
          value={zoom}
          onChange={setZoom}
          options={{ fit: "适应窗口", "1": "原图 100%", "2": "原图 200%", "4": "原图 400%" }}
        />
      </div>
      <div className="flex items-center gap-4 text-sm">
        <span>分割位置</span>
        <Slider
          aria-label="分割位置"
          className="flex-1"
          value={[split]}
          min={0}
          max={100}
          step={1}
          disabled={!canCompare || mode !== "compare"}
          onValueChange={(value) => setSplit(value[0])}
        />
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        {original && (
          <a
            className="underline underline-offset-4"
            href={original}
            target="_blank"
            rel="noopener noreferrer"
          >
            打开原图
          </a>
        )}
        {enhanced && (
          <a
            className="underline underline-offset-4"
            href={enhanced}
            target="_blank"
            rel="noopener noreferrer"
          >
            打开超分图
          </a>
        )}
      </div>
      <div ref={canvas} className="image-canvas">
        <div ref={stage} className="image-stage" style={{ width, height }}>
          {original && (
            <img
              ref={base}
              src={original}
              alt="原图预览"
              draggable={false}
              onLoad={(event) => {
                if (
                  event.currentTarget !== base.current ||
                  event.currentTarget.currentSrc !== original
                )
                  return;
                setNatural({
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                });
                setOriginalError(false);
              }}
              onError={() => {
                setOriginalError(true);
                setNatural({ width: 0, height: 0 });
              }}
            />
          )}
          {enhanced && (
            <img
              ref={enhancedImage}
              src={enhanced}
              alt="超分图预览"
              draggable={false}
              className="enhanced-image"
              style={{
                visibility: showEnhanced ? "visible" : "hidden",
                clipPath: mode === "enhanced" ? "none" : `inset(0 ${100 - split}% 0 0)`,
              }}
              onLoad={(event) => {
                if (
                  event.currentTarget === enhancedImage.current &&
                  event.currentTarget.currentSrc === enhanced
                ) {
                  setAvailable(true);
                  setEnhancedError(false);
                }
              }}
              onError={() => {
                setAvailable(false);
                setEnhancedError(true);
              }}
            />
          )}
          {canCompare && mode === "compare" && (
            <button
              type="button"
              className="image-divider"
              style={{ left: `${split}%` }}
              aria-label="拖动图片对比分割线"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                drag(event);
              }}
              onPointerMove={drag}
              onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
              onPointerCancel={(event) =>
                event.currentTarget.releasePointerCapture(event.pointerId)
              }
              onKeyDown={(event) => {
                if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                  event.preventDefault();
                  setSplit(
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? 100
                        : Math.max(0, Math.min(100, split + (event.key === "ArrowLeft" ? -1 : 1))),
                  );
                }
              }}
            />
          )}
        </div>
      </div>
      <p className="muted">状态是历史处理结果，缓存可能失效；原图为当前文件，不保存历史快照。</p>
    </div>
  );
}
