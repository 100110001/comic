import type { AddRow } from "./report.ts";
import { syncDiff } from "./sync-diff.ts";
import path from "node:path";
import { config } from "../../config.ts";
import { scanComics } from "./scan.ts";
import { withImportLock, databaseIdentity } from "../../utils/import-lock.ts";
import {
  matchScannedComicIds,
  planComicPresence,
  readComicPresence,
} from "../../utils/import-presence.ts";
import { evaluateMissingGuard } from "../../utils/missing-guard.ts";

import { createMissingConfirmation } from "../../utils/missing-confirmation.ts";

export async function previewMissing(add?: AddRow) {
  return withImportLock("read", (conn) => {
    // scanComics 只扫描；不能调用会写 scan.json 的 scan()。
    const comics = scanComics(config.comicRoot);
    config.library.validateScan(comics);
    if (comics.length === 0) throw new Error("扫描为空");
    const rows = readComicPresence(conn);
    const scannedIds = matchScannedComicIds(conn, comics);
    const plan = planComicPresence(rows, scannedIds, config.library);
    const missingIds = new Set(
      plan.changes
        .filter((change) => !change.present)
        .map((change) => change.id),
    );
    return {
      ...(add
        ? syncDiff(conn, config.library, comics, missingIds, add)
        : { fingerprint: null, unchanged: null }),
      event: "comic_missing_preview" as const,
      sourceRoot: path.resolve(config.comicRoot),
      scannedComics: comics.length,
      candidates: plan.missing
        .filter((row) => missingIds.has(row.id))
        .map((row) => ({ id: row.id, title: row.title, author: row.author })),
      alreadyDeletedMissing: plan.missing.filter(
        (row) => row.deleted_at != null,
      ).length,
      unknownRootSkipped: plan.unknownRoot.length,
      missingGuard: evaluateMissingGuard(plan),
      confirmation: createMissingConfirmation(
        plan,
        config.comicRoot,
        databaseIdentity(conn),
      ),
    };
  });
}
