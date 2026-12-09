import { db } from "../db/knex";
import { superResolution } from "./super-resolution";
import { ServiceError } from "./service-error";
import type { ImageRequest } from "./images";

export async function submitSuperResolutionJobs(images: ImageRequest[]) {
  const rows = await db("images")
    .whereIn(
      "id",
      images.map((item) => item.id),
    )
    .select("id", "path");
  const jobs = [];
  for (const [priority, item] of images.entries()) {
    const row = rows.find((row) => row.id === item.id);
    if (!row) throw new ServiceError("not_found", "图片不存在");
    jobs.push(
      await superResolution.request(
        { id: row.id, path: row.path, version: item.version },
        priority,
      ),
    );
  }
  return jobs;
}
