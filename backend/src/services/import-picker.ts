import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import path from "node:path";
import { digest } from "./import-source.ts";
import { ServiceError } from "./service-error.ts";

// 参数固定，来源仅由桌面上的人选择。路径通过标准输出返回，不拼接脚本。
const dialog = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
if (-not [Environment]::UserInteractive) { throw 'No desktop' }
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[Windows.Forms.Application]::EnableVisualStyles()
$folder = [Windows.Forms.FolderBrowserDialog]::new()
$owner = [Windows.Forms.Form]::new()
try {
  $owner.ShowInTaskbar = $false
  $owner.TopMost = $true
  $owner.Opacity = 0
  $owner.Show()
  $folder.Description = '仅在你刚点击了漫画管理页的「选择目录」时继续。允许当前页面浏览此目录并向正式书库导入漫画。'
  $folder.ShowNewFolderButton = $false
  if ($folder.ShowDialog($owner) -eq [Windows.Forms.DialogResult]::OK) {
    [Console]::Write($folder.SelectedPath)
  }
} finally {
  $folder.Dispose()
  $owner.Dispose()
}
`;

async function pickImportDirectory(signal: AbortSignal) {
  const systemRoot = process.env.SystemRoot;
  if (process.platform !== "win32" || !systemRoot)
    throw new Error("需要 Windows 桌面");
  const exe = path.join(
    systemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const { stdout } = await promisify(execFile)(
    exe,
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-Command", dialog],
    {
      windowsHide: true,
      encoding: "utf8",
      timeout: 120000,
      maxBuffer: 128 * 1024,
      signal,
      env: {
        SystemRoot: systemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        USERPROFILE: process.env.USERPROFILE,
        LOCALAPPDATA: process.env.LOCALAPPDATA,
        APPDATA: process.env.APPDATA,
      },
    },
  );
  return stdout || null;
}

export const desktopPicker = { choose: pickImportDirectory };
export type ImportScope = {
  directory: string;
  rootId: string;
  jobs: Set<string>;
};
let current:
  | { bearer: string; origin: string; scope: ImportScope; expires: number }
  | undefined;
let picking = false;

export function findImportScope(header: string, origin: string) {
  if (current && Date.now() >= current.expires) current = undefined;
  if (current && current.origin === origin && current.bearer === header)
    return current.scope;
}

export async function chooseImportSource(origin: string, signal: AbortSignal) {
  if (picking) throw new ServiceError("conflict", "请先完成已打开的目录选择");
  picking = true;
  try {
    const selected = await desktopPicker.choose(signal);
    if (!selected || signal.aborted) return null;
    if (
      !path.isAbsolute(selected) ||
      /^[/\\]{2}/.test(selected) ||
      path.dirname(selected) === selected
    )
      throw new ServiceError(
        "conflict",
        "请选择本机的下载文件夹或漫画目录，不能选整个磁盘或网络共享",
      );
    const directory = path.resolve(selected);
    const rootId = digest(directory);
    const session = "local-import-" + randomBytes(32).toString("hex");
    current = {
      bearer: "Bearer " + session,
      origin,
      scope: { directory, rootId, jobs: new Set() },
      expires: Date.now() + 60 * 60_000,
    };
    return { session, rootId };
  } finally {
    picking = false;
  }
}
