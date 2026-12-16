import { version, minimumSupportedVersion } from "../../package.json";

export function apiFetch(url: string, init: RequestInit) {
  const headers = new Headers(init.headers);
  headers.set("X-Comic-Version", version);
  headers.set("X-Comic-Minimum-Version", minimumSupportedVersion);
  return fetch(url, { ...init, headers });
}
