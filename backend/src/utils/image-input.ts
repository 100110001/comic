import { z } from "zod";
import { positiveIdSchema } from "./route-input";

export const jobKeySchema = z
  .string()
  .length(64)
  .refine((key) => !/[^a-f0-9]/.test(key));

export const imageReferenceSchema = z.object({
  id: z.int().positive(),
  version: z.string().regex(/^\d+-\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?$/),
});

export const dimensionsSchema = z
  .string()
  .transform((value) => value.split(","))
  .pipe(z.array(positiveIdSchema).min(1).max(11))
  .refine((ids) => new Set(ids).size === ids.length)
  .transform((ids) => ids.join(","));

export const SUPER_RESOLUTION_WINDOW_SIZE = 11;
