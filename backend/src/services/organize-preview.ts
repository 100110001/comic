import fs from "node:fs";
import path from "node:path";
import { config } from "../config.ts";
import { organizeComic, type OrganizeEvent } from "./maintenance/organize.ts";

export function previewOrganize() {
  const root = path.resolve(config.comicRoot);
  if (
    !config.comicRoot ||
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
      !entry.isDirectory() ||
      entry.isSymbolicLink() ||
      entry.name.startsWith(".")
    )
      continue;
    directories++;
    const target = path.join(root, entry.name);
    try {
      issues += organizeComic(target, true, (event) => {
        totalItems++;
        if (items.length < 200)
          items.push({
            ...event,
            source: display(event.source),
            ...(event.target ? { target: display(event.target) } : {}),
          });
      });
    } catch {
      issues++;
      totalItems++;
      if (items.length < 200)
        items.push({ action: "error", source: entry.name.slice(0, 160) });
    }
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
