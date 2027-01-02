import { z } from "zod";
const id = z.uuid();
const name = z.string().min(1).max(255);
const sha = z.string().regex(/^[0-9a-f]{64}$/);
const page = z
  .object({
    name,
    bytes: z
      .int()
      .positive()
      .max(64 * 1024 * 1024),
    sha,
  })
  .strict();
const chapter = z
  .object({
    name,
    files: z.array(page).min(1).max(65536),
    replace: sha.nullable(),
  })
  .strict();
export const planSchema = z
  .object({
    name,
    move: z.boolean(),
    chapters: z.array(chapter).min(1).max(5000),
  })
  .strict();
export type UploadPlan = z.infer<typeof planSchema>;
export const workCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("manifest"), id }).strict(),
  z.object({ action: z.literal("state") }).strict(),
  z
    .object({ action: z.literal("inspect"), name, marker: id.optional() })
    .strict(),
  z
    .object({
      action: z.literal("enqueue"),
      plan: planSchema,
      confirmed: z.literal(true),
    })
    .strict(),
  z
    .object({
      action: z.literal("control"),
      id,
      command: z.enum(["pause", "continue", "cancel", "up", "down"]),
    })
    .strict(),
  z
    .object({
      action: z.literal("backup"),
      id,
      index: z.int().nonnegative().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("delete"),
      ids: z.array(id).min(1).max(100),
      confirmed: z.literal(true),
    })
    .strict(),
  z
    .object({
      action: z.literal("restore"),
      id,
      replace: sha,
      confirmed: z.literal(true),
    })
    .strict(),
]);
export type WorkCommand = z.infer<typeof workCommand>;
export interface TransferJob {
  id: string;
  name: string;
  signature: string;
  move: boolean;
  status:
    | "upload"
    | "waiting"
    | "running"
    | "paused"
    | "failed"
    | "completed"
    | "cancelled";
  message: string;
  createdAt: string;
  count: number;
  received: number;
  bytes: number;
  uploaded: number;
  verified: number;
  chapter: string;
  filename: string;
  current: number;
  pages: number;
  chapters: number;
  chapterIndex: number;
}
export interface ChapterBackup {
  id: string;
  name: string;
  chapter: string;
  createdAt: string;
  count: number;
  bytes: number;
}
export interface DiskChapter {
  name: string;
  stamp: string;
  files: UploadPlan["chapters"][number]["files"];
}
export interface WorkspaceData {
  plan: UploadPlan | null;
  jobs: TransferJob[] | null;
  backups: ChapterBackup[] | null;
  disk: DiskChapter[] | null;
  job: TransferJob | null;
  image: string | null;
  halted: boolean | null;
}
