import { useState, useRef, useEffect } from "react";
import { clock, ms, type Category } from "@/lib/monitor";
export function Trend({
  records,
  timestamp,
  stacked = false,
}: {
  records: { requestedAt: string; elapsedMs?: number; category: Category }[];
  timestamp: string;
  stacked?: boolean;
}) {
  const now = Math.floor(new Date(timestamp).getTime() / 60000);
  const buckets = Array.from({ length: 15 }, (_, i) => ({
    minute: now - 14 + i,
    api: 0,
    image: 0,
    count: 0,
    elapsed: 0,
  }));
  for (const r of records) {
    const bucket = buckets.find(
      (b) => b.minute === Math.floor(new Date(r.requestedAt).getTime() / 60000),
    );
    if (bucket) {
      bucket[r.category]++;
      bucket.count++;
      bucket.elapsed += r.elapsedMs ?? 0;
    }
  }
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);
  const step = Math.ceil(Math.max(1, ...buckets.map((b) => b.count)) / 4);
  const timeStep = Math.ceil(
    Math.max(1, ...buckets.map((b) => (b.count ? b.elapsed / b.count : 0))) / 4,
  );
  const end = width - (stacked ? 8 : String(timeStep * 4).length * 10 + 8);
  const band = (end - 32) / 15;
  const bar = Math.max(2, Math.min(36, band * 0.64));
  const y = (n: number) => 168 - 38 * n;
  const hasData = buckets.some((b) => b.count);
  return (
    <div ref={container} className="trend">
      {hasData ? (
        <>
          <div className="legend muted">
            <span>{stacked ? "普通接口" : "请求数"}</span>
            <span>{stacked ? "原图" : "平均耗时 (ms) · 右轴"}</span>
          </div>
          <svg
            width="100%"
            height="204"
            role="img"
            aria-label={stacked ? "每分钟请求量，按类别分布" : "每分钟请求量和平均耗时"}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <line
                  x1={32}
                  x2={end}
                  y1={y(i)}
                  y2={y(i)}
                  stroke="var(--border)"
                  strokeDasharray={i ? "4 4" : undefined}
                />
                <text x={24} y={y(i) + 5} textAnchor="end">
                  {step * i}
                </text>
                {!stacked && (
                  <text x={end + 6} y={y(i) + 5}>
                    {timeStep * i}
                  </text>
                )}
              </g>
            ))}
            {buckets.map((b, i) => {
              const x = 32 + band * (i + 0.5);
              const prev = buckets[i - 1];
              const time = clock(b.minute * 60000).slice(0, 5);
              const avg = b.count ? b.elapsed / b.count : 0;
              return (
                <g key={b.minute}>
                  <rect
                    x={x - bar / 2}
                    y={y((stacked ? b.api : b.count) / step)}
                    width={bar}
                    height={(38 * (stacked ? b.api : b.count)) / step}
                    rx={2}
                    fill="var(--chart-api)"
                  />
                  {stacked && (
                    <rect
                      x={x - bar / 2}
                      y={y(b.count / step)}
                      width={bar}
                      height={(38 * b.image) / step}
                      rx={2}
                      fill="var(--chart-image)"
                    />
                  )}
                  {!stacked && b.count > 0 && (
                    <g fill="var(--chart-image)">
                      {prev?.count > 0 && (
                        <line
                          x1={x - band}
                          x2={x}
                          y1={y(prev.elapsed / prev.count / timeStep)}
                          y2={y(avg / timeStep)}
                          stroke="var(--chart-image)"
                          strokeWidth={2}
                        />
                      )}
                      <circle cx={x} cy={y(avg / timeStep)} r={4} stroke="var(--card)" />
                    </g>
                  )}
                  {(band > 22 ? [0, 3, 7, 11, 14] : band > 12 ? [0, 7, 14] : [0, 14]).includes(
                    i,
                  ) && (
                    <text
                      x={i === 0 ? 32 : i === 14 ? end : x}
                      y={192}
                      textAnchor={i === 0 ? "start" : i === 14 ? "end" : "middle"}
                    >
                      {time}
                    </text>
                  )}
                  <rect className="time-bucket" x={x - band / 2} y={8} width={band} height={160}>
                    <title>
                      {time} · 普通接口 {b.api} 次 · 原图 {b.image} 次
                      {b.count ? " · 平均 " + ms(avg) : ""}
                    </title>
                  </rect>
                </g>
              );
            })}
          </svg>
          <p className="muted">仅统计保留的明细，较早时段可能不完整。</p>
        </>
      ) : (
        <p className="empty">最近 15 分钟暂无请求</p>
      )}
    </div>
  );
}
