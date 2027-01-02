param(
  [string]$BaseRef = 'HEAD',
  [switch]$Committed,
  [switch]$ReportToCI,
  [string]$PullRequestBody,
  [ValidateSet('review','none','patch','minor','major')][string]$Impact = 'review'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
function Read-GitResult {
  $result = git -C $root -c core.quotePath=false @args
  if ($LASTEXITCODE -ne 0) { throw "无法读取 Git 变更，请检查基准和本地历史" }
  $result
}

$base = Read-GitResult rev-parse --verify --end-of-options "$BaseRef^0"
$target = @(if ($Committed) { 'HEAD' })
$paths = @(Read-GitResult diff --name-only --no-renames $base @target --)
if (!$Committed) { $paths += @(Read-GitResult ls-files --others --exclude-standard) }
$paths = @($paths | Sort-Object -Unique)
if (Read-GitResult ls-tree --name-only $base -- version.json) {
  $before = Read-GitResult show ("{0}:version.json" -f $base)
  $baseline = $before -join [Environment]::NewLine | ConvertFrom-Json
  $old = $baseline.version
} else {
  # 统一发版之前的历史提交以 Flutter 版本为准。
  $pubspec = Read-GitResult show ("{0}:app/pubspec.yaml" -f $base)
  if (($pubspec -join "`n") -notmatch '(?m)^version: ([^+\s]+)\+') { throw '历史基准缺少版本' }
  $old = $Matches[1]
}
$source = if ($Committed) {
  (Read-GitResult show HEAD:version.json) -join [Environment]::NewLine | ConvertFrom-Json
} else {
  Get-Content -LiteralPath (Join-Path $root 'version.json') -Raw -Encoding UTF8 | ConvertFrom-Json
}
$current = $source.version
foreach ($v in @($old,$current)) {
  if ($v -notmatch '^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$') { throw '无法确定稳定版本' }
}
$previous = [version]$old
$next = [version]$current
if ($next -lt $previous) { throw "系统版本从 $old 降至 $current，请检查根版本文件" }

# 只排除明确不交付的文件。重命名按删除和新增处理，避免漏掉移出产品目录的文件。
$product = @($paths | Where-Object {
  $_ -cnotmatch '^(?:\.github/|\.claude/|\.githooks/|docs/|specs/|scripts/|app/test/|(?:backend|web)/tests/)' -and
  $_ -notmatch '^(?:(?:app|backend|web)/)?[^/]+\.md$' -and
  $_ -cnotmatch '^(?:\.gitignore|\.gitattributes|(?:app|backend|web)/\.gitignore)$'
})
$warn = $false
if ($ReportToCI) {
  if (!$Committed) { throw 'CI 只接受提交间比较' }
  $skipRelease = $PullRequestBody -match '(?m)^(?:暂缓发版|无需发版)[：:][ \t]*\S'
  if ($next -gt $previous) {
    if ($skipRelease) { throw 'PR 声明不发版却已升版，请统一发版决定' }
    if ($source.releaseFrom -isnot [string] -or $source.releaseFrom -cne $old -or
        $source.buildNumber -ne ([long]$baseline.buildNumber + 1)) {
      throw '发版声明或构建号与主分支不符，请同步 main 后重新核算版本'
    }
    & "$PSScriptRoot/validate-release.ps1" -Version $current -PreviousRef $base
    # 无父提交的仓库起点没有合并 PR，仍做版本校验，但只能通过标签入口发布。
    $commitHeader = (Read-GitResult cat-file -p HEAD) -join "`n"
    $hasParent = ($commitHeader -split "`n`n", 2)[0] -match '(?m)^parent '
    if ($hasParent -and $env:GITHUB_OUTPUT) { Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value "tag=v$current" }
  } elseif ($paths -contains 'version.json' -or $paths -contains 'releases/update.json') {
    throw '发布元数据已变化但版本未递增，请核对并行 PR 的版本'
  } elseif ($product.Count -and $PSBoundParameters.ContainsKey('PullRequestBody')) {
    if (!$skipRelease) {
      throw '交付文件已变化，请在当前 PR 准备版本，或在正文单独一行填写“暂缓发版：原因”或“无需发版：原因”'
    }
  }
}
if ($next -gt $previous) {
  $message = "统一版本已从 $old 更新至 $current，请核对发版清单。"
  $oldMinimum = if ($baseline.minimumSupportedVersion) { $baseline.minimumSupportedVersion } else { '0.0.0' }
  $message += "最低支持版本：$oldMinimum → $($source.minimumSupportedVersion)。请在 PR 中说明保留或调整的依据。"
  if ($ReportToCI -and $hasParent) { $message += "合并到 main 且四项检查通过后自动发布 v$current。" }
} elseif ($ReportToCI -and $skipRelease) {
  $message = "PR 已说明本次不发布，保持 $current。"
} elseif ($Impact -eq 'none' -or (!$product.Count -and $Impact -eq 'review')) {
  $message = "本次变更无需升级，保持 $current。"
} else {
  $warn = $true
  $major = "$($previous.Major + 1).0.0"
  $minor = "$($previous.Major).$($previous.Minor + 1).0"
  $patch = "$($previous.Major).$($previous.Minor).$($previous.Build + 1)"
  $message = switch ($Impact) {
    'patch' { "兼容修复，建议统一升级至 $patch。" }
    'minor' { "兼容新功能，建议统一升级至 $minor。" }
    'major' { "存在不兼容改动，建议统一升级至 $major。" }
    default { "版本仍为 $current，需评估发版。兼容修复选 $patch，新功能选 $minor，破坏性改动选 $major。" }
  }
}
if ($next -eq $previous) {
  $message += "请同时复核最低支持版本（当前为 $($source.minimumSupportedVersion)），提高前须取得明确授权并说明原因。"
}
Write-Host "版本检查（$($paths.Count) 个变更文件）$message"
if ($warn) {
  $product | Select-Object -First 12 | ForEach-Object { Write-Host "  - $_" }
  if ($product.Count -gt 12) { Write-Host "  另有 $($product.Count - 12) 个文件" }
}
if ($ReportToCI) {
  if ($warn) { Write-Host "::warning title=统一版本检查::$message" }
  if ($env:GITHUB_STEP_SUMMARY) {
    Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value "### 统一版本检查`n`n$message"
  }
}
