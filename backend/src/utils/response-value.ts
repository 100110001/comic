// 不把坏数据强制转换成成功响应中的0、false、NaN/null或占位字符串。
const invalid = () => new Error("响应字段不符合数据契约");
export function responseInteger(
  value: unknown,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (
    typeof value !== "number" &&
    !(typeof value === "string" && /^-?\d+$/.test(value))
  )
    throw invalid();
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max)
    throw invalid();
  return number;
}
export function responseText(value: unknown): string {
  if (typeof value !== "string") throw invalid();
  return value;
}
export function responseNullableText(value: unknown): string | null {
  return value == null ? null : responseText(value);
}
export function responseBoolean(value: unknown): boolean {
  if (value === true || value === 1 || value === "1") return true;
  if (value === false || value === 0 || value === "0") return false;
  throw invalid();
}
export function responseDate(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date && Number.isFinite(value.getTime()))
    return value.toISOString();
  // 历史 DATETIME 与当前写入都保存本机墙上时间，出口仍以 UTC ISO 表达。
  if (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
  ) {
    const parsed = new Date(value.replace(" ", "T"));
    const parts = [
      parsed.getFullYear(),
      parsed.getMonth() + 1,
      parsed.getDate(),
      parsed.getHours(),
      parsed.getMinutes(),
      parsed.getSeconds(),
    ];
    if (value.split(/[- :]/).every((part, i) => Number(part) === parts[i]))
      return parsed.toISOString();
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const parsed = new Date(value);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString() === value)
      return value;
  }
  throw invalid();
}
