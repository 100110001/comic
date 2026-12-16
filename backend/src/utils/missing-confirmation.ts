import { createHash } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import type { planComicPresence } from "./import-presence";

const argumentsSchema = z.union([
  z.tuple([]),
  z.tuple([
    z.literal("--confirm-missing"),
    z
      .string()
      .length(64)
      .regex(/^[a-f0-9]{64}$/),
  ]),
]);

export function parseMissingConfirmation(args: string[]) {
  return argumentsSchema.parse(args)[1];
}

export function createMissingConfirmation(
  plan: ReturnType<typeof planComicPresence>,
  root: string,
  target: { host: string; port: number; database: string },
  visibleBeforeImport = plan.visibleCount,
) {
  const ids = new Set(
    plan.changes.filter((change) => !change.present).map((change) => change.id),
  );
  const candidates = plan.missing
    .filter((row) => ids.has(row.id))
    .map((row) => [row.id, row.title, row.author ?? null] as const)
    .sort((a, b) => a[0] - b[0]);
  const resolved = path.resolve(root);
  // 这是可复算的状态校验码，不是授权令牌；只选目标字段，不序列化凭据。
  const state = [
    "comic-missing-v1",
    target.host,
    target.port,
    target.database,
    process.platform === "win32" ? resolved.toLowerCase() : resolved,
    ...(plan.library && plan.library.identity !== plan.library.root
      ? [plan.library.identity]
      : []),
    ...(plan.library?.previous ? [plan.library.previous] : []),
    visibleBeforeImport,
    candidates,
  ];
  return createHash("sha256").update(JSON.stringify(state)).digest("hex");
}

export class MissingConfirmationError extends Error {
  constructor() {
    super("缺失候选或库信息已变化，未执行缺失标记；请重新预览并核对校验码");
  }
}

export function enforceMissingConfirmation(
  expected: string | undefined,
  actual: string,
) {
  if (expected !== undefined && expected !== actual)
    throw new MissingConfirmationError();
}
