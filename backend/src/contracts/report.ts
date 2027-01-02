import { z } from "zod";
export const reportQuery = z
  .object({
    q: z.string().max(200).optional(),
    book: z.string().max(255).optional(),
    kind: z.string().max(80).optional(),
    page: z
      .string()
      .regex(/^[1-9]\d{0,6}$/)
      .optional(),
  })
  .strict();
export type ReportQuery = z.input<typeof reportQuery>;
export interface ReportRow {
  book: string;
  kind: string;
  file: string;
  advice: string;
  before: string | null;
  after: string | null;
  comicId: number | null;
}
export interface ReportPage {
  rows: ReportRow[];
  total: number;
  books: number;
  groups: { kind: string; count: number }[];
  matches: number;
  page: number;
  pages: number;
}
