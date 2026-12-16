import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import pkg from "./package.json" with { type: "json" };
import { checkWebVersion } from "./src/lib/version.ts";

export default defineConfig(({ mode }) => {
  const target =
    loadEnv(mode, process.cwd(), "ADMIN_PROXY_TARGET").ADMIN_PROXY_TARGET ||
    "http://127.0.0.1:8888";
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "comic-web-version",
        apply: "build",
        generateBundle() {
          const policy = {
            latestVersion: pkg.version,
            minimumSupportedVersion:
              loadEnv(mode, process.cwd(), "COMIC_WEB_").COMIC_WEB_MINIMUM_VERSION ?? "0.0.0",
          };
          checkWebVersion(pkg.version, policy);
          this.emitFile({
            type: "asset",
            fileName: "version.json",
            source: JSON.stringify(policy),
          });
        },
      },
    ],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: {
      port: 5173,
      strictPort: true,
      // 按完整路径段匹配，避免把 /api-debug 页面转发给后端。
      // 维护接口会比对 Origin 与 Host，代理需保留浏览器访问的主机和端口。
      proxy: { "^/(api|static)(/|[?]|$)": { target, changeOrigin: false } },
    },
    preview: { port: 4173, strictPort: true, proxy: {} },
  };
});
