import { z } from "zod";
const ids = z
  .array(z.int().positive())
  .min(1)
  .max(100)
  .refine((a) => new Set(a).size === a.length);
const scope = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("rename"), id: z.int().positive() }).strict(),
  z.object({ kind: z.literal("order"), ids }).strict(),
]);
export type RepairScope = z.infer<typeof scope>;
export const reviewInput = z
  .object({ operation: z.literal("review"), scope })
  .strict();
export const applyReview = z
  .object({
    operation: z.literal("apply-review"),
    confirmed: z.literal(true),
    previewId: z.uuid(),
  })
  .strict();
export const applyWorker = z
  .object({
    operation: z.literal("apply-review"),
    scope,
    stamp: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export const reviewSchema = z
  .object({
    scope,
    stamp: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable(),
    note: z.string().max(1200),
    items: z
      .array(
        z
          .object({
            id: z.int().positive(),
            ok: z.boolean(),
            message: z.string().max(200),
          })
          .strict(),
      )
      .max(100),
    cache: z.enum(["cleared", "skipped"]).nullable(),
  })
  .strict();
export type Review = z.infer<typeof reviewSchema>;
