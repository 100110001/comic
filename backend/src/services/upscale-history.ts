import path from "node:path";
import type { Monitor, UpscaleJob, UpscaleRecord } from "../contracts/monitor";

export interface UpscaleSource {
  id: number;
  path: string;
  version: string;
}

export type UpscaleRequestRecord = Pick<
  UpscaleRecord,
  "id" | "imageId" | "filename" | "requestedAt" | "priority" | "status"
> &
  Partial<UpscaleRecord>;
interface RequestRecord extends UpscaleRequestRecord {
  epoch: number;
  time: number;
}

const limit = 500;

/** 每次提交独立计数；共享推理任务只同步状态，不覆盖原请求的图片 ID。 */
export class UpscaleHistory {
  private readonly requests: RequestRecord[] = [];
  private total = 0;

  begin(
    source: UpscaleSource,
    priority: number,
    epoch: number,
    comicRoot: string,
  ): RequestRecord {
    const time = Date.now();
    const relative = path.relative(
      path.resolve(comicRoot || "."),
      path.resolve(source.path),
    );
    const safe =
      comicRoot &&
      relative &&
      relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative) &&
      /^\d+-\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?$/.test(source.version);
    const record: RequestRecord = {
      id: ++this.total,
      imageId: source.id,
      filename: path.basename(source.path),
      requestedAt: new Date(time).toISOString(),
      priority,
      status: "submitting",
      epoch,
      time,
      ...(safe
        ? {
            originalUrl: `/static/${relative.split(path.sep).map(encodeURIComponent).join("/")}?v=${source.version}`,
          }
        : {}),
    };
    this.requests.push(record);
    if (this.requests.length > limit) this.requests.shift();
    return record;
  }

  submitted(
    record: RequestRecord,
    job: UpscaleJob,
    kind: NonNullable<UpscaleRecord["kind"]>,
    size?: { width: number; height: number },
  ): void {
    record.kind = kind;
    if (size) {
      record.width = size.width;
      record.height = size.height;
    }
    this.applyJob(record, job);
  }

  failed(record: RequestRecord, message: string): void {
    record.status = "failed";
    record.error = message;
    record.elapsedMs = Date.now() - record.time;
  }

  private applyJob(record: RequestRecord, job: UpscaleJob): void {
    Object.assign(record, job, { imageId: record.imageId });
    if (job.status === "ready" || job.status === "failed")
      record.elapsedMs = Date.now() - record.time;
  }

  update(job: UpscaleJob, epoch: number): void {
    for (const record of this.requests) {
      if (
        record.key !== job.key ||
        record.epoch !== epoch ||
        (record.status !== "queued" && record.status !== "running")
      )
        continue;
      this.applyJob(record, job);
    }
  }

  cancelPending(): void {
    for (const record of this.requests) {
      if (["submitting", "queued", "running"].includes(record.status)) {
        this.failed(record, "超分缓存已清理，任务已取消");
      }
    }
  }

  snapshot(): Pick<Monitor, "total" | "limit" | "requests"> {
    return {
      total: this.total,
      limit,
      requests: this.requests
        .slice()
        .reverse()
        .map((record) => ({
          id: record.id,
          imageId: record.imageId,
          filename: record.filename,
          requestedAt: record.requestedAt,
          priority: record.priority,
          status: record.status,
          kind: record.kind ?? null,
          key: record.key ?? null,
          originalUrl: record.originalUrl ?? null,
          url: record.url ?? null,
          width: record.width ?? null,
          height: record.height ?? null,
          error: record.error ?? null,
          elapsedMs: record.elapsedMs ?? Date.now() - record.time,
        })),
    };
  }
}
