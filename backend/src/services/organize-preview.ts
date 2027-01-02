import type { AddRow } from "./maintenance/report.ts";
import { readEntries, isImage } from "../utils/comic-layout.ts";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.ts";
import { organizeComic, type OrganizeEvent } from "./maintenance/organize.ts";

export async function previewOrganize(
  add?: AddRow,
  libraryRoot = config.comicRoot,
) {
  const root = path.resolve(libraryRoot);
  if (
    !libraryRoot ||
    !fs.lstatSync(root).isDirectory() ||
    fs.lstatSync(root).isSymbolicLink()
  )
    throw new Error("漫画库不是普通目录");
  const displayRoot = fs.realpathSync(root);
  const items: Array<OrganizeEvent | { action: "error"; source: string }> = [];
  let totalItems = 0;
  let issues = 0;
  let directories = 0;
  const display = (value: string) =>
    path.relative(displayRoot, value).slice(0, 160);
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (
      entry.name.startsWith(".") ||
      (!entry.isDirectory() && !entry.isSymbolicLink())
    )
      continue;
    directories++;
    const target = path.join(root, entry.name);
    const book = entry.name;
    const rows: Parameters<AddRow>[0][] = [];
    const issue = (advice: string) => ({
      book,
      kind: "冲突",
      file: book,
      advice,
      before: book,
      after: null,
      comicId: null,
    });
    const relative = (p: string) =>
      path.relative(displayRoot, p).replaceAll(path.sep, "/");
    try {
      if (entry.isSymbolicLink()) throw Error("不支持链接目录");
      issues += organizeComic(target, true, (event) => {
        if (add) {
          if (event.action === "conflict") {
            const children = readEntries(target);
            rows.push(
              issue(
                children.some((e) => e.name.toLowerCase() === "original")
                  ? "original 已存在或层级混合，不合并、不覆盖"
                  : children.some((e) => e.name === "默认")
                    ? "默认章节与散图冲突"
                    : "没有可整理的章节或图片",
              ),
            );
          } else if (event.target) {
            const files = readEntries(event.source).filter((e) =>
              event.action === "group-images" ? isImage(e) : e.isFile(),
            );
            let bytes = 0;
            for (const f of files) {
              const stat = fs.lstatSync(path.join(event.source, f.name));
              if (!stat.isFile()) throw Error("文件类型变化");
              bytes += stat.size;
            }
            rows.push({
              book,
              kind: event.action === "group-images" ? "散图归章" : "章节迁入",
              file: relative(event.source),
              before:
                relative(event.source) +
                (event.action === "group-images" ? "/（散图）" : "/"),
              after: relative(event.target) + "/",
              comicId: null,
              advice:
                files.length +
                " 个文件 · " +
                bytes.toLocaleString("zh-CN") +
                " 字节",
            });
          }
        }
        totalItems++;
        if (items.length < 200)
          items.push({
            ...event,
            source: display(event.source),
            ...(event.target ? { target: display(event.target) } : {}),
          });
      });
      if (!rows.length && add)
        rows.push({
          book,
          kind: "无需整理",
          file: book,
          advice: "已使用标准层级",
          before: book + "/original/",
          after: book + "/original/",
          comicId: null,
        });
    } catch (err) {
      rows.length = 0;
      rows.push(
        issue(
          err instanceof Error &&
            !("code" in err) &&
            /^(书库内不支持链接|不支持链接目录|original 下|文件类型变化)/.test(
              err.message,
            )
            ? err.message
            : "目录无法读取或层级异常，核对权限和链接",
        ),
      );
      issues++;
      totalItems++;
      if (items.length < 200)
        items.push({ action: "error", source: entry.name.slice(0, 160) });
    }
    for (const row of rows) add?.(row);
  }
  return {
    directories,
    issues,
    totalItems,
    items,
    truncated: totalItems > items.length,
    readOnly: true as const,
  };
}
