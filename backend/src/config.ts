import dotenv from "dotenv";
import path from "node:path";
import { z } from "zod";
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

const portSchema = z
  .string()
  .min(1)
  .refine((value) => !/[^0-9]/.test(value))
  .transform(Number)
  .pipe(z.int().min(1).max(65535));

function portEnv(key: string, fallback: number): number {
  const parsed = portSchema.safeParse(env(key) ?? String(fallback));
  if (!parsed.success) throw new Error(`${key} 必须为 1～65535 的十进制整数`);
  return parsed.data;
}

function positiveEnv(key: string, fallback: number): number {
  const value = Number(env(key));
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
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
    enabled: (env("WAIFU2X_ENABLED") ?? "1") === "1",
    executable: waifu2xExecutable,
    modelDir: path.resolve(
      env("WAIFU2X_MODEL_DIR") ??
        path.join(path.dirname(waifu2xExecutable), "models-cunet"),
    ),
    cacheDir: path.resolve(env("WAIFU2X_CACHE_DIR") ?? "data/super-resolution"),
    maxBytes: positiveEnv("WAIFU2X_CACHE_MB", 2048) * 1024 * 1024,
    timeoutMs: positiveEnv("WAIFU2X_TIMEOUT_MS", 60000),
  },
  port: portEnv("PORT", 8888),
  comicRoot: env("COMIC_ROOT") ?? "",
  imageMaxConcurrentReads: positiveEnv("IMAGE_MAX_CONCURRENT_READS", 1),
  db: {
    host: env("DB_HOST") ?? "",
    port: portEnv("DB_PORT", 3306),
    user: env("DB_USER") ?? "",
    password: env("DB_PASSWORD") ?? "",
    name: env("DB_NAME") ?? "",
  },
  redis: {
    host: env("REDIS_HOST") ?? "127.0.0.1",
    port: portEnv("REDIS_PORT", 6379),
  },
};
