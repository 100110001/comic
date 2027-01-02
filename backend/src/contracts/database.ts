import { z } from "zod";
const snapshot = z
  .object({ id: z.uuid(), stamp: z.string().regex(/^[a-f0-9]{64}$/) })
  .strict();
const target = snapshot.extend({
  bytes: z.int().nonnegative(),
  createdAt: z.string(),
});
export const databaseInput = z
  .object({
    operation: z.literal("database"),
    command: z.discriminatedUnion("action", [
      z
        .object({ action: z.literal("list"), page: z.int().min(1).max(100000) })
        .strict(),
      z.object({ action: z.literal("check") }).strict(),
      z
        .object({ action: z.literal("backup"), confirmed: z.literal(true) })
        .strict(),
      z.object({ action: z.literal("verify"), target: snapshot }).strict(),
      z
        .object({
          action: z.literal("delete"),
          targets: z
            .array(snapshot)
            .min(1)
            .max(25)
            .refine((a) => new Set(a.map((t) => t.id)).size === a.length),
          confirmed: z.literal(true),
        })
        .strict(),
    ]),
  })
  .strict();
export const databaseSchema = z
  .object({
    sqlite: z.string(),
    bytes: z.int().nonnegative(),
    readOnly: z.boolean(),
    schema: z.int(),
    total: z.int(),
    page: z.int().positive(),
    files: z.array(target).max(25),
    message: z.string(),
    ok: z.boolean(),
    action: z.enum(["list", "check", "backup", "verify", "delete"]),
  })
  .strict();
export type DatabaseInput = z.infer<typeof databaseInput>;
export type DatabaseResult = z.infer<typeof databaseSchema>;
