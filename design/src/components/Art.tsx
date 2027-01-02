import type { CSSProperties } from "react";
import { illustrations } from "../model/catalog";
// 样图按原始拼图的分格计算像素尺寸，布局、实际大小和图片裁切使用同一组边界。
const storyRows = [
  [0, 36.4],
  [36.4, 71.3],
  [71.3, 100],
];
const pageRows = [
  [0, 34.9],
  [34.9, 66.7],
  [66.7, 100],
];
export const sourceWidth = (id: number) => (id === 0 ? 1024 / 2 : 1086 / 4);
export function ratio(id: number, page: number) {
  const tile = id % illustrations;
  const [start, end] =
    id === 0
      ? storyRows[Math.floor(page / 2)]
      : tile < 12
        ? [0, 100 / 3]
        : pageRows[Math.floor((tile % 12) / 4)];
  const height = ((id === 0 ? 1536 : 1448) * (end - start)) / 100;
  return sourceWidth(id) / height;
}
export function Art({ id, page }: { id: number; page?: number }) {
  if (id === 0 && page !== undefined) {
    const [a, b] = storyRows[Math.floor(page / 2)];
    return (
      <span className="art">
        <span
          className="sheet story"
          style={{
            backgroundPosition: (page % 2) * 100 + "% " + (a * 100) / (100 - b + a) + "%",
            backgroundSize: "200% " + 10000 / (b - a) + "%",
          }}
        />
      </span>
    );
  }
  const frame = page === undefined ? 0 : (page % 3) + 1;
  const tile = id % illustrations;
  const sheet = Math.floor(tile / 12) + (frame ? 2 : 0);
  const row = Math.floor((tile % 12) / 4);
  const [start, end] = pageRows[row];
  const style: CSSProperties = {
    backgroundPositionX: ((tile % 4) * 100) / 3 + "%",
    backgroundPositionY: row * 50 + "%",
    transform: frame > 1 ? "scale(1.57)" : undefined,
    transformOrigin: "50% " + (frame === 2 ? "8%" : "92%"),
  };
  if (sheet === 3) {
    style.backgroundSize = "400% " + 10000 / (end - start) + "%";
    style.backgroundPositionY = (100 * start) / (100 - end + start) + "%";
  }
  return (
    <span className="art">
      <span className={"sheet s" + sheet} style={style} />
    </span>
  );
}
