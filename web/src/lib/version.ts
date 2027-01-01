function parts(value: unknown) {
  if (typeof value !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value))
    throw new Error("管理端版本必须为稳定版本 X.Y.Z");
  return value.split(".").map(BigInt);
}

function below(a: bigint[], b: bigint[]) {
  const i = a.findIndex((n, index) => n !== b[index]);
  return i !== -1 && a[i] < b[i];
}

export function checkWebVersion(version: string, policy: unknown) {
  if (
    !policy ||
    typeof policy !== "object" ||
    !("latestVersion" in policy) ||
    !("minimumSupportedVersion" in policy)
  )
    throw new Error("管理端版本清单不完整");
  const current = parts(version);
  const latest = parts(policy.latestVersion);
  const minimum = parts(policy.minimumSupportedVersion);
  if (below(latest, minimum)) throw new Error("管理端最低版本超过最新版本");
  if (!below(current, latest)) return null;
  return { latest: latest.join("."), required: below(current, minimum) };
}

export function checkServerVersion(current: string, minimum: string, health: unknown) {
  if (!health || typeof health !== "object" || !("status" in health) || health.status !== "ok")
    throw new Error("服务器状态无效");
  const legacy = !("version" in health) && !("minimumSupportedVersion" in health);
  const server = parts(legacy ? "0.0.0" : "version" in health ? health.version : undefined);
  const required = parts(
    legacy
      ? "0.0.0"
      : "minimumSupportedVersion" in health
        ? health.minimumSupportedVersion
        : undefined,
  );
  if (below(server, required)) throw new Error("后端最低版本越界");
  if (below(parts(current), required))
    return "请更新管理端至 v" + required.join(".") + " 或更高版本";
  if (below(server, parts(minimum))) return "请升级后端至 v" + minimum + " 或更高版本";
  return "";
}
