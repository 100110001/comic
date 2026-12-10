import { z } from "zod";
export const syncResultSchema = z
  .object({
    schemaVersion: z.literal(1),
    event: z.literal("comic_sync_result"),
    runId: z.uuid(),
    completedAt: z.string().refine((value) => {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))
        return false;
      const time = Date.parse(value);
      return Number.isFinite(time) && new Date(time).toISOString() === value;
    }),
    status: z.enum(["success", "failed"]),
    stage: z.enum([
      "validate",
      "connect",
      "lock",
      "scan",
      "missing-check",
      "import",
      "mark-missing",
      "save",
      "cache",
      "close",
    ]),
    scannedComics: z.int().nonnegative().nullable(),
    database: z.enum(["not-started", "partial-or-unknown", "completed"]),
    cache: z.enum(["not-started", "unknown", "cleared", "skipped"]),
    durationMs: z.int().nonnegative(),
    message: z.string().max(300).optional(),
    missingGuard: z
      .object({
        missingCount: z.int().nonnegative(),
        visibleBeforeImport: z.int().nonnegative(),
        maxCount: z.literal(10),
        maxPercent: z.literal(20),
        blocked: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type SyncResult = z.infer<typeof syncResultSchema>;
export const missingPreviewSchema = z
  .object({
    scannedComics: z.int().nonnegative(),
    candidates: z
      .array(
        z
          .object({
            id: z.int().positive(),
            title: z.string(),
            author: z.string().nullable(),
          })
          .strict(),
      )
      .max(200),
    candidateCount: z.int().nonnegative(),
    truncated: z.boolean(),
    alreadyDeletedMissing: z.int().nonnegative(),
    unknownRootSkipped: z.int().nonnegative(),
    missingGuard: syncResultSchema.shape.missingGuard.unwrap(),
    confirmation: z.string().regex(/^[a-f0-9]{64}$/),
    readOnly: z.literal(true),
  })
  .strict();
export const organizePreviewSchema = z
  .object({
    directories: z.int().nonnegative(),
    issues: z.int().nonnegative(),
    totalItems: z.int().nonnegative(),
    items: z
      .array(
        z
          .object({
            action: z.enum([
              "move",
              "remove-empty-directory",
              "group-images",
              "conflict",
              "skip",
              "error",
            ]),
            source: z.string(),
            target: z.string().optional(),
            count: z.int().nonnegative().optional(),
          })
          .strict(),
      )
      .max(200),
    truncated: z.boolean(),
    readOnly: z.literal(true),
  })
  .strict();
export const chapterOrderResultSchema = z
  .object({
    chaptersFixed: z.int().nonnegative(),
    comicsFixed: z.int().nonnegative(),
    cache: z.enum(["cleared", "skipped"]),
    database: z.literal("completed"),
  })
  .strict();
export const maintenanceResultSchemas = {
  "preview-missing": missingPreviewSchema,
  "preview-organize": organizePreviewSchema,
  sync: syncResultSchema,
  "fix-chapter-order": chapterOrderResultSchema,
};
const common = {
  id: z.uuid(),
  status: z.enum([
    "running",
    "finalizing",
    "succeeded",
    "failed",
    "interrupted",
  ]),
  startedAt: z.string(),
  completedAt: z.string().optional(),
  message: z.string().optional(),
  terminationPending: z.boolean().optional(),
  stage: z
    .enum([
      "starting",
      "validate",
      "connect",
      "lock",
      "scan",
      "missing-check",
      "import",
      "mark-missing",
      "save",
      "cache",
      "close",
      "repair",
      "main-cache",
    ])
    .optional(),
  mainCache: z.enum(["paused", "invalidated", "disabled"]).optional(),
};
export const maintenanceJobSchema = z.discriminatedUnion("operation", [
  z.object({
    ...common,
    operation: z.literal("preview-missing"),
    result: missingPreviewSchema.optional(),
  }),
  z.object({
    ...common,
    operation: z.literal("preview-organize"),
    result: organizePreviewSchema.optional(),
  }),
  z.object({
    ...common,
    operation: z.literal("sync"),
    result: syncResultSchema.optional(),
  }),
  z.object({
    ...common,
    operation: z.literal("fix-chapter-order"),
    result: chapterOrderResultSchema.optional(),
  }),
]);
export type MissingPreviewResult = z.infer<typeof missingPreviewSchema>;
export type OrganizePreviewResult = z.infer<typeof organizePreviewSchema>;
export type ChapterOrderResult = z.infer<typeof chapterOrderResultSchema>;
export type MaintenanceJobBase = z.infer<z.ZodObject<typeof common>>;
