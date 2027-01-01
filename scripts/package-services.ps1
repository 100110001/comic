param(
  [Parameter(Mandatory)][string]$OutputDirectory,
  [string]$Root = (Split-Path -Parent $PSScriptRoot)
)
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path -LiteralPath $Root).Path
$OutputDirectory = (Resolve-Path -LiteralPath $OutputDirectory).Path
$source = Get-Content (Join-Path $Root 'version.json') -Raw | ConvertFrom-Json
$web = Get-Content (Join-Path $Root 'web/dist/version.json') -Raw | ConvertFrom-Json
if ($web.latestVersion -cne $source.version -or $web.minimumSupportedVersion -cne $source.minimumSupportedVersion) {
  throw '管理端构建版本与根版本不一致'
}
function Write-Bundle($name, $files) {
  $path = Join-Path $OutputDirectory "comic-$name.zip"
  $zip = [IO.Compression.ZipFile]::Open($path, 'Create')
  try {
    foreach ($entry in $files.Keys) {
      $file = Get-Item -LiteralPath $files[$entry]
      if (!$file.Length) { throw "发布文件为空：$entry" }
      [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $entry) | Out-Null
    }
  } finally { $zip.Dispose() }
}
# 仅打包构建输出和运行所需文件，排除本机配置、书库、日志及依赖目录。
$backend = Join-Path $Root 'backend'
$files = @{
  'package.json' = Join-Path $backend 'package.json'
  'pnpm-lock.yaml' = Join-Path $backend 'pnpm-lock.yaml'
}
$drizzle = Join-Path $backend 'drizzle'
if (Test-Path -LiteralPath $drizzle -PathType Container) {
  $journal = Join-Path $drizzle 'meta/_journal.json'
  $files['drizzle/meta/_journal.json'] = $journal
  $entries = (Get-Content -LiteralPath $journal -Raw | ConvertFrom-Json).entries
  if (!$entries) { throw '缺少 SQLite 迁移记录' }
  foreach ($entry in $entries) {
    if ($entry.tag -notmatch '^[0-9]+_[a-zA-Z0-9_-]+$') { throw '无效的 SQLite 迁移文件名' }
    $name = "$($entry.tag).sql"
    $files["drizzle/$name"] = Join-Path $drizzle $name
  }
} elseif (Test-Path -LiteralPath (Join-Path $backend 'src/db/schema.sql') -PathType Leaf) {
  # 手动重试从 main 取工具，但必须按原始标签的目录结构交付。
  $files['dist/db/schema.sql'] = Join-Path $backend 'src/db/schema.sql'
} else {
  throw '缺少后端数据库结构文件'
}
$src = Join-Path $backend 'src'
# tsc 不会清除已删除模块留下的旧文件。仅收录现有源码对应的产物。
foreach ($file in Get-ChildItem $src -Recurse -File -Filter '*.ts' -Exclude '*.d.ts') {
  $js = [IO.Path]::ChangeExtension([IO.Path]::GetRelativePath($src,$file.FullName), '.js')
  $files["dist/$($js.Replace('\','/'))"] = Join-Path $backend "dist/$js"
}
if (!$files.ContainsKey('dist/server.js')) { throw '缺少后端启动入口' }
Write-Bundle 'backend' $files
$dist = Join-Path $Root 'web/dist'
$files = @{
  'index.html' = Join-Path $dist 'index.html'
  'version.json' = Join-Path $dist 'version.json'
}
foreach ($file in Get-ChildItem (Join-Path $dist 'assets') -Recurse -File) {
  if ($file.Extension -eq '.map') { throw '不能发布源码映射' }
  $files[[IO.Path]::GetRelativePath($dist,$file.FullName).Replace('\','/')] = $file.FullName
}
if (!($files.Keys -like '*.js') -or !($files.Keys -like '*.css')) { throw '缺少管理端脚本或样式' }
Write-Bundle 'web' $files
