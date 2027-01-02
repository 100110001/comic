import { z } from "zod";

const key = z.string().regex(/^[a-f0-9]{64}$/);
const count = z.int().nonnegative();
export const importLocation = z
  .object({
    trail: z.array(key).max(12),
    mode: z.enum(["browse", "batch", "book"]),
    offset: count.max(1_000_000),
  })
  .strict();
export const previewImportInput = importLocation.extend({
  operation: z.literal("preview-import"),
});
export const selectImportInput = z
  .object({
    operation: z.literal("import-selected"),
    previewId: z.uuid(),
    selected: z.array(key).min(1).max(40),
    confirmed: z.literal(true),
  })
  .strict();
export const workerImportInput = importLocation.extend({
  operation: z.literal("import-selected"),
  selected: z
    .array(z.object({ id: key, stamp: key }).strict())
    .min(1)
    .max(40),
});
export const importProgressSchema = z
  .object({
    current: count,
    total: count,
    bytes: count,
    totalBytes: count,
  })
  .strict();
export const importPreviewSchema = importLocation.extend({
  label: z.string().max(260),
  total: count,
  folders: z
    .array(z.object({ id: key, name: z.string().max(255) }).strict())
    .max(40),
  items: z
    .array(
      z
        .object({
          id: key,
          stamp: key,
          name: z.string().max(255),
          title: z.string(),
          author: z.string().nullable(),
          status: z.enum([
            "new",
            "append",
            "restore",
            "index",
            "same",
            "blocked",
          ]),
          chapters: count,
          images: count,
          bytes: count,
          added: count,
          chapterNames: z.array(z.string().max(70)).max(6),
          copyBytes: count,
          normalize: z.boolean(),
          reason: z.string(),
        })
        .strict(),
    )
    .max(40),
});
export const selectedImportSchema = importLocation.extend({
  items: z
    .array(
      z
        .object({
          name: z.string(),
          ok: z.boolean(),
          copied: count,
          reason: z.string(),
        })
        .strict(),
    )
    .max(40),
});
export type ImportPreview = z.infer<typeof importPreviewSchema>;
export type SelectedImport = z.infer<typeof selectedImportSchema>;
export type ImportProgress = z.infer<typeof importProgressSchema>;
export type ImportLocation = z.infer<typeof importLocation>;
export type ImportRequest = z.infer<typeof workerImportInput>;
