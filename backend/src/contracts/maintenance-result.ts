import { databaseSchema } from "./database.ts";
import { reviewSchema } from "./review.ts";
import {
  importPreviewSchema,
  selectedImportSchema,
  importProgressSchema,
} from "./comic-import.ts";
import { z } from "zod";
export const missingGuardSchema = z
  .object({
    missingCount: z.int().nonnegative(),
    visibleBeforeImport: z.int().nonnegative(),
    maxCount: z.literal(10),
    maxPercent: z.literal(20),
    blocked: z.boolean(),
  })
  .strict();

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
    message: z.string().max(300).nullable().default(null),
    missingGuard: missingGuardSchema.nullable().default(null),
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
    fingerprint: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable()
      .default(null),
    unchanged: z.int().nonnegative().nullable().default(null),
    candidateCount: z.int().nonnegative(),
    truncated: z.boolean(),
    alreadyDeletedMissing: z.int().nonnegative(),
    unknownRootSkipped: z.int().nonnegative(),
    missingGuard: missingGuardSchema,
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
            target: z.string().nullable().default(null),
            count: z.int().nonnegative().nullable().default(null),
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
export const healthSchema = z
  .object({
    readOnly: z.literal(true),
    images: z.int().nonnegative(),
    total: z.int().nonnegative(),
    truncated: z.boolean(),
    groups: z.array(
      z.object({ kind: z.string(), count: z.int().nonnegative() }).strict(),
    ),
    items: z
      .array(
        z
          .object({
            kind: z.string(),
            file: z.string().max(250),
            advice: z.string(),
          })
          .strict(),
      )
      .max(200),
  })
  .strict();
export type HealthResult = z.infer<typeof healthSchema>;
const cleared = z.object({ cache: z.literal("cleared") }).strict();
export const maintenanceResultSchemas = {
  "clear-cache": cleared,
  database: databaseSchema,
  review: reviewSchema,
  "apply-review": reviewSchema,
  "preview-import": importPreviewSchema,
  "import-selected": selectedImportSchema,
  "library-health": healthSchema,
  "preview-missing": missingPreviewSchema,
  "preview-organize": organizePreviewSchema,
  sync: syncResultSchema,
  "fix-chapter-order": chapterOrderResultSchema,
};
const common = {
  counts: z
    .object({ succeeded: z.int().nonnegative(), failed: z.int().nonnegative() })
    .strict()
    .nullable()
    .default(null),
  progress: importProgressSchema.nullable().default(null),
  id: z.uuid(),
  status: z.enum([
    "running",
    "finalizing",
    "succeeded",
    "failed",
    "interrupted",
  ]),
  startedAt: z.string(),
  completedAt: z.string().nullable().default(null),
  message: z.string().nullable().default(null),
  terminationPending: z.boolean().default(false),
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
      "copy",
      "verify",
      "main-cache",
    ])
    .nullable()
    .default(null),
  mainCache: z
    .enum(["paused", "invalidated", "disabled"])
    .nullable()
    .default(null),
};
export const maintenanceJobSchema = z.discriminatedUnion("operation", [
  z.object({
    ...common,
    operation: z.literal("clear-cache"),
    result: cleared.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("database"),
    result: databaseSchema.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("review"),
    result: reviewSchema.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("apply-review"),
    result: reviewSchema.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("preview-import"),
    result: importPreviewSchema.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("import-selected"),
    result: selectedImportSchema.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("library-health"),
    result: healthSchema.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("preview-missing"),
    result: missingPreviewSchema.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("preview-organize"),
    result: organizePreviewSchema.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("sync"),
    result: syncResultSchema.nullable().default(null),
  }),
  z.object({
    ...common,
    operation: z.literal("fix-chapter-order"),
    result: chapterOrderResultSchema.nullable().default(null),
  }),
]);
export type MissingPreviewResult = z.infer<typeof missingPreviewSchema>;
export type OrganizePreviewResult = z.infer<typeof organizePreviewSchema>;
export type ChapterOrderResult = z.infer<typeof chapterOrderResultSchema>;
export type MaintenanceJobBase = z.infer<z.ZodObject<typeof common>>;
