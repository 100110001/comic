import { readFileSync } from "node:fs";
import manifest from "../../package.json" with { type: "json" };
const { version, minimumSupportedVersion } = manifest;

function parts(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)
  )
    throw new Error("后端版本必须为稳定版本 X.Y.Z");
  return value.split(".").map(BigInt);
}

function below(a: bigint[], b: bigint[]) {
  const i = a.findIndex((n, index) => n !== b[index]);
  return i !== -1 && a[i] < b[i];
}

export function checkBackendVersion(
  file = process.env.COMIC_BACKEND_VERSION_FILE,
) {
  let policy;
  try {
    policy =
      file === undefined
        ? { latestVersion: version, minimumSupportedVersion }
        : JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("无法读取后端版本清单，请检查 COMIC_BACKEND_VERSION_FILE");
  }
  const current = parts(version);
  const latest = parts(policy?.latestVersion);
  const minimum = parts(policy?.minimumSupportedVersion);
  if (below(latest, minimum)) throw new Error("后端最低版本超过最新版本");
  if (below(current, minimum))
    throw new Error(
      `后端 v${version} 低于最低版本 v${policy.minimumSupportedVersion}，请升级后再启动`,
    );
  if (below(current, latest))
    return `后端 v${version} 可升级至 v${policy.latestVersion}，本次继续启动`;
  return null;
}

export function clientCompatibility(
  client: string | undefined,
  required: string | undefined,
  floor = minimumSupportedVersion,
) {
  if (client === undefined && required === undefined)
    return floor === "0.0.0"
      ? null
      : "客户端未声明版本，请升级客户端至 v" + floor + " 或更高版本";
  const current = parts(client);
  const minimum = parts(required);
  if (below(current, minimum)) throw new Error("客户端最低版本越界");
  if (below(current, parts(floor)))
    return "请升级客户端至 v" + floor + " 或更高版本";
  if (below(parts(version), minimum))
    return "请升级后端至 v" + required + " 或更高版本";
  return null;
}
