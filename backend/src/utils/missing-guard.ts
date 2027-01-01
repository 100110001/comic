import type { planComicPresence } from "./import-presence.ts";

export interface MissingGuard {
  missingCount: number;
  visibleBeforeImport: number;
  maxCount: 10;
  maxPercent: 20;
  blocked: boolean;
}

export function evaluateMissingGuard(
  plan: ReturnType<typeof planComicPresence>,
  visibleBeforeImport = plan.visibleCount,
): MissingGuard {
  const missingCount = new Set(
    plan.changes.filter((change) => !change.present).map((change) => change.id),
  ).size;
  return {
    missingCount,
    visibleBeforeImport,
    maxCount: 10,
    maxPercent: 20,
    // 使用整数比较：恰好 20% 放行，零基数且有缺失时拒绝。
    blocked: missingCount > 10 || missingCount * 5 > visibleBeforeImport,
  };
}

export class MissingGuardError extends Error {
  readonly guard: MissingGuard;
  constructor(guard: MissingGuard) {
    super("缺失数量超过保护阈值，未执行缺失标记；请先预览并检查挂载与目录");
    this.guard = guard;
  }
}

export function enforceMissingGuard(
  plan: ReturnType<typeof planComicPresence>,
  visibleBeforeImport = plan.visibleCount,
) {
  const guard = evaluateMissingGuard(plan, visibleBeforeImport);
  if (guard.blocked) throw new MissingGuardError(guard);
}
