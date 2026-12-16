import { LibraryPaths } from "./utils/library-paths";
import dotenv from "dotenv";
import { parsePort, parsePositiveInteger } from "./utils/config-input";
dotenv.config();

function env(key: string): string | undefined {
  return process.env[key];
}

export function validateConfig() {
  const required = [
    "PORT",
    "COMIC_ROOT",
    "DB_HOST",
    "DB_PORT",
    "DB_USER",
    "DB_PASSWORD",
    "DB_NAME",
  ];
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
  db: {
    host: env("DB_HOST") ?? "",
    port: parsePort(env("DB_PORT"), "DB_PORT", 3306),
    user: env("DB_USER") ?? "",
    password: env("DB_PASSWORD") ?? "",
    name: env("DB_NAME") ?? "",
  },
  redis: {
    host: env("REDIS_HOST") ?? "127.0.0.1",
    port: parsePort(env("REDIS_PORT"), "REDIS_PORT", 6379),
  },
};
