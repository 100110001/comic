import express from "express";

// Node.js 24 的 reviver 提供原始数字文本；保留指数写法，让正文 schema 拒绝，
// 避免 JSON.parse 将 1e3 转成 1000 后丢失输入形式。仅用于声明了整数字段的接口。
export function integerFieldsJson(
  fields: readonly string[],
): express.RequestHandler {
  return express.json({
    reviver(key: string, value: unknown, context?: { source?: string }) {
      if (
        fields.includes(key) &&
        typeof value === "number" &&
        context?.source &&
        /[eE]/.test(context.source)
      ) {
        return context.source;
      }
      return value;
    },
  });
}

export const readingProgressJson: express.RequestHandler = integerFieldsJson([
  "chapterId",
  "pageNumber",
  "expectedRevision",
]);
export const imageReferencesJson: express.RequestHandler = integerFieldsJson([
  "id",
  "priority",
]);
