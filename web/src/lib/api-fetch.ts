import pkg from "../../package.json" with { type: "json" };

export const versionEvents = new EventTarget();

export async function apiFetch(url: string, init: RequestInit) {
  const headers = new Headers(init.headers);
  headers.set("X-Comic-Version", pkg.version);
  headers.set("X-Comic-Minimum-Version", pkg.minimumSupportedVersion);
  const response = await fetch(url, { ...init, headers });
  if (response.status === 412) versionEvents.dispatchEvent(new Event("incompatible"));
  return response;
}
