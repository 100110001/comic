import { LibraryPaths } from "./utils/library-paths";
import dotenv from "dotenv";
import path from "node:path";
import {
  parsePort,
  parsePositiveInteger,
  parseEnabled,
} from "./utils/config-input";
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

const waifu2xExecutable = path.resolve(
  env("WAIFU2X_EXECUTABLE") ??
    path.join(
      "tools",
      "waifu2x",
      process.platform === "win32"
        ? "waifu2x-ncnn-vulkan.exe"
        : "waifu2x-ncnn-vulkan",
    ),
);

export const config = {
  superResolution: {
    enabled: parseEnabled(env("WAIFU2X_ENABLED")),
    executable: waifu2xExecutable,
    modelDir: path.resolve(
      env("WAIFU2X_MODEL_DIR") ??
        path.join(path.dirname(waifu2xExecutable), "models-cunet"),
    ),
    cacheDir: path.resolve(env("WAIFU2X_CACHE_DIR") ?? "data/super-resolution"),
    maxBytes:
      parsePositiveInteger(
        env("WAIFU2X_CACHE_MB"),
        "WAIFU2X_CACHE_MB",
        2048,
        Math.floor(Number.MAX_SAFE_INTEGER / 1048576),
      ) * 1048576,
    timeoutMs: parsePositiveInteger(
      env("WAIFU2X_TIMEOUT_MS"),
      "WAIFU2X_TIMEOUT_MS",
      60000,
      2147483647,
    ),
  },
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
