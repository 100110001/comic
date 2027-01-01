import "./load-env.ts";
import { LibraryPaths } from "./utils/library-paths.ts";
import { parsePort, parsePositiveInteger } from "./utils/config-input.ts";

function env(key: string): string | undefined {
  return process.env[key];
}

export function validateConfig() {
  const required = ["PORT", "COMIC_ROOT"];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(`Missing required env vars: ${missing.join(", ")}`);
  }
}

export const config = {
  port: parsePort(env("PORT"), "PORT", 8888),
  comicRoot: env("COMIC_ROOT") ?? "",
  library: new LibraryPaths(
    env("COMIC_ROOT") ?? "",
    env("COMIC_LIBRARY_ID"),
    env("COMIC_LEGACY_ROOT"),
  ),
  imageMaxConcurrentReads: parsePositiveInteger(
    env("IMAGE_MAX_CONCURRENT_READS"),
    "IMAGE_MAX_CONCURRENT_READS",
    1,
  ),
};
