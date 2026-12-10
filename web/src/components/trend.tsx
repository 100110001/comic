import { categories, clock, ms, type Category } from "@/lib/monitor";
export function Trend({
  records,
  timestamp,
  stacked = false,
}: {
  records: { requestedAt: string; elapsedMs?: number; category?: Category }[];
  timestamp: string;
  stacked?: boolean;
}) {
  const now = Math.floor(new Date(timestamp).getTime() / 60000);
  const buckets = Array.from({ length: 15 }, (_, i) => ({
    minute: now - 14 + i,
    api: 0,
    image: 0,
    upscale: 0,
    count: 0,
    elapsed: 0,
  }));
  for (const r of records) {
    const bucket = buckets.find(
      (b) => b.minute === Math.floor(new Date(r.requestedAt).getTime() / 60000),
    );
    if (bucket) {
      bucket[r.category ?? "upscale"]++;
      bucket.count++;
      bucket.elapsed += r.elapsedMs ?? 0;
    }
  }
  if (!buckets.some((b) => b.count)) return <p className="empty">最近十五分钟暂无请求。</p>;
  const max = Math.max(1, ...buckets.map((b) => b.count));
  const maxMs = Math.max(1, ...buckets.map((b) => (b.count ? b.elapsed / b.count : 0)));
  const colors = {
    api: "var(--chart-api)",
    image: "var(--chart-image)",
    upscale: "var(--chart-upscale)",
    count: "var(--primary)",
  };
  return (
    <>
      <div className="overflow-x-auto">
        <svg
          viewBox="0 0 720 220"
          className="min-w-[580px] w-full"
          role="img"
          aria-label={stacked ? "最近十五分钟请求量，按类别分布" : "最近十五分钟请求量和平均耗时"}
        >
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <line x1="38" x2="660" y1={175 - i * 48} y2={175 - i * 48} stroke="var(--border)" />
              <text x="0" y={180 - i * 48} fill="currentColor" fontSize="14">
                {Math.round((max * i) / 3)}
              </text>
              {!stacked && (
                <text x="668" y={180 - i * 48} fill="currentColor" fontSize="14">
                  {Math.round((maxMs * i) / 3)}
                </text>
              )}
            </g>
          ))}
          {buckets.map((b, i) => {
            let bottom = 175;
            const x = 46 + i * 41;
            return (
              <g key={b.minute}>
                {(stacked ? (["api", "image", "upscale"] as const) : (["count"] as const)).map(
                  (k) => {
                    const height = (b[k] / max) * 144;
                    bottom -= height;
                    return (
                      <rect
                        key={k}
                        x={x}
                        y={bottom}
                        width="25"
                        height={height}
                        rx="2"
                        fill={colors[k]}
                      >
                        <title>
                          {clock(b.minute * 60000)} · {b[k]} 次
                        </title>
                      </rect>
                    );
                  },
                )}
                {!stacked && b.count > 0 && (
                  <>
                    <circle
                      cx={x + 12}
                      cy={175 - (b.elapsed / b.count / maxMs) * 144}
                      r="4"
                      fill="var(--foreground)"
                    >
                      <title>{ms(b.elapsed / b.count)}</title>
                    </circle>
                    {i > 0 && buckets[i - 1].count > 0 && (
                      <line
                        x1={x - 29}
                        x2={x + 12}
                        y1={175 - (buckets[i - 1].elapsed / buckets[i - 1].count / maxMs) * 144}
                        y2={175 - (b.elapsed / b.count / maxMs) * 144}
                        stroke="var(--foreground)"
                      />
                    )}
                  </>
                )}
                {(i % 4 === 0 || i === 14) && (
                  <text x={x} y="205" fill="currentColor" fontSize="14">
                    {clock(b.minute * 60000).slice(0, 5)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="muted">
        {stacked
          ? Object.entries(categories)
              .filter(([k]) => k !== "all")
              .map(([k, name]) => (
                <span key={k} style={{ color: colors[k as Category] }} className="mr-4">
                  ● {name}
                </span>
              ))
          : "柱形：请求数（左轴） · 折线：平均耗时 ms（右轴）"}{" "}
        · 基于保留明细，较早时间桶可能不完整。
      </p>
    </>
  );
}
