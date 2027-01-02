import type { Comic } from "./scan.ts";

// 只供本地观察者展示，不通过 IPC 发送书名、路径或扫描树。
type SyncEvent =
  | { type: "scan" | "import"; current: number; total: number; title: string }
  | { type: "snapshot"; comics: Comic[]; path: string }
  | { type: "missing"; title: string; author: string | null }
  | { type: "unknown"; title: string }
  | {
      type: "completed";
      newComicCount: number;
      newChapterCount: number;
      newImageCount: number;
      missingCount: number;
      marked: boolean;
    }
  | { type: "history-error" };
export type Observer = (event: SyncEvent) => void;
export function notify(observer: Observer | undefined, event: SyncEvent) {
  try {
    observer?.(event);
  } catch {
    // 终端输出失败不影响事务及历史记录。
  }
}
