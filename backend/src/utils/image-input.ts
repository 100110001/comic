import { z } from "zod";
import { positiveIdSchema } from "./route-input";

export const dimensionsSchema = z
  .string()
  .transform((value) => value.split(","))
  .pipe(z.array(positiveIdSchema).min(1).max(11))
  .refine((ids) => new Set(ids).size === ids.length)
  .transform((ids) => ids.join(","));
