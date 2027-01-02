import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import codepoints from "../assets/icons.json";
import { useApp } from "../model/state";
export type SymbolName = keyof typeof codepoints;
export function Icon({ name }: { name: SymbolName }) {
  return (
    <i
      className="icon"
      aria-hidden="true"
      data-icon={name}
      data-glyph={String.fromCodePoint(codepoints[name])}
    />
  );
}
export function Tool({
  label,
  icon,
  onClick,
  disabled,
  className = "",
}: {
  label: string;
  icon: SymbolName;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={"round " + className}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
    >
      <Icon name={icon} />
    </button>
  );
}
export function SkeletonBlock({ width, height }: { width?: number; height: number }) {
  return <span className="skeletonBlock" style={{ width, height }} />;
}

export function Status({
  message,
  retry,
  icon = "cloud_off",
}: {
  message: string;
  retry?: () => void;
  icon?: SymbolName;
}) {
  return (
    <div className="empty" role="status">
      <Icon name={icon} />
      <p>{message}</p>
      {retry && (
        <button className="action" onClick={retry}>
          重试
        </button>
      )}
    </div>
  );
}
export function Header({ title, children }: { title: ReactNode; children?: ReactNode }) {
  const { back } = useApp();
  return (
    <header className="pageHeader route">
      <div className="row">
        <Tool label="返回" icon="arrow_back" onClick={back} />
        <h2 className="grow pageHeading">{title}</h2>
        {children}
      </div>
    </header>
  );
}
type SegmentProps = {
  label: string;
  items: string[];
  value: number;
  change: (i: number) => void;
  icons?: SymbolName[];
  swatches?: string[];
};

export function Segments({ label, items, value, change, icons, swatches }: SegmentProps) {
  const group = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const count = items.length,
    decorated = !!(icons || swatches);
  useLayoutEffect(() => {
    const node = group.current!;
    function layout() {
      const available = node.clientWidth - 4,
        width = available / count;
      const font = parseFloat(getComputedStyle(node).fontSize);
      node.classList.toggle(
        "vertical",
        decorated && ((count >= 4 && available < 480) || width < font * 4 + 30),
      );
      node.classList.toggle("wrapped", width < font * (decorated ? 4 : 2) + 6);
      node.style.setProperty("--wrap-cols", available > font * 9 ? "2" : "1");
    }
    const observer = new ResizeObserver(layout);
    observer.observe(node);
    layout();
    return () => observer.disconnect();
  }, [count, decorated]);
  return (
    <div
      ref={group}
      role="group"
      aria-label={label}
      className="seg"
      style={{ "--count": count, "--active": value } as CSSProperties}
    >
      <span className="segThumb" />
      {items.map((item, i) => (
        <button
          key={item}
          type="button"
          className={i === value ? "current" : ""}
          aria-pressed={i === value}
          onClick={(e) => {
            if (e.detail === 0 || start.current === null) {
              if (value !== i) change(i);
            }
            start.current = null;
          }}
          onPointerDown={(e) => {
            start.current = null;
            if (e.button !== 0 || group.current?.classList.contains("wrapped")) return;
            start.current = e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerCancel={() => {
            start.current = null;
          }}
          onPointerUp={(e) => {
            if (start.current === null) return;
            if (Math.abs(e.clientX - start.current) < 6) {
              start.current = null;
              return;
            }
            const rect = group.current!.getBoundingClientRect();
            const target = Math.floor(((e.clientX - rect.left - 2) * count) / (rect.width - 4));
            change(Math.max(0, Math.min(count - 1, target)));
          }}
          onKeyDown={(e) => {
            const next = (
              {
                ArrowLeft: (i + items.length - 1) % items.length,
                ArrowRight: (i + 1) % items.length,
                Home: 0,
                End: items.length - 1,
              } as Record<string, number>
            )[e.key];
            if (next === undefined) return;
            e.preventDefault();
            e.currentTarget.parentElement?.querySelectorAll("button")[next].focus();
            change(next);
          }}
        >
          {icons && <Icon name={icons[i]} />}
          {swatches && (
            <span
              className="swatch"
              style={{
                background: i === 0 ? "linear-gradient(112deg,#fff 50%,#353539 50%)" : swatches[i],
              }}
            />
          )}
          {item}
        </button>
      ))}
    </div>
  );
}
export function Choice(props: SegmentProps) {
  return (
    <div className="optionRow">
      <h3>{props.label}</h3>
      <Segments {...props} />
    </div>
  );
}
export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  change: (v: number) => void;
}) {
  return (
    <input
      type="range"
      aria-label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      disabled={max <= min}
      onChange={(e) => change(Number(e.target.value))}
      style={{ "--pct": ((value - min) * 100) / Math.max(1, max - min) + "%" } as CSSProperties}
    />
  );
}
