$ErrorActionPreference = 'Stop'
$sourceRoot = Split-Path -Parent $PSScriptRoot
$fixtureRoot = Join-Path ([IO.Path]::GetTempPath()) ('comic-release-test-' + [guid]::NewGuid().ToString('N'))
$originalLocation = Get-Location
$originalOutput = $env:GITHUB_OUTPUT
$originalSummary = $env:GITHUB_STEP_SUMMARY
$utf8 = [Text.UTF8Encoding]::new($false)

function Assert-True($condition, [string]$message) {
  if (!$condition) { throw $message }
}
function Expect-Failure([scriptblock]$action, [string]$message) {
  $failed = $false
  try { & $action } catch { $failed = $true; Write-Host "预期拒绝：$($_.Exception.Message)" }
  Assert-True $failed $message
}

try {
  foreach ($dir in @('app/lib', 'scripts', 'releases', 'assets', 'backend', 'web')) {
    New-Item -ItemType Directory -Path (Join-Path $fixtureRoot $dir) -Force | Out-Null
  }
  Copy-Item -LiteralPath (Join-Path $sourceRoot 'scripts/release.ps1') -Destination (Join-Path $fixtureRoot 'scripts/release.ps1')
  Copy-Item -LiteralPath (Join-Path $sourceRoot 'scripts/validate-release.ps1') -Destination (Join-Path $fixtureRoot 'scripts/validate-release.ps1')
  [IO.File]::WriteAllText((Join-Path $fixtureRoot 'app/pubspec.yaml'), "version: 1.2.1+7`n  msix_version: 1.2.1.0`n", $utf8)
  [IO.File]::WriteAllText((Join-Path $fixtureRoot 'app/installer.iss'), "AppVersion=1.2.1`n", $utf8)
  [IO.File]::WriteAllText((Join-Path $fixtureRoot 'CHANGELOG.md'), "# 更新日志`n## [1.2.1]`n", $utf8)
  $base = [ordered]@{version='1.2.1'; minimumSupportedVersion='0.0.0'}
  foreach ($project in @('backend','web')) {
    [IO.File]::WriteAllText((Join-Path $fixtureRoot "$project/package.json"), ($base | ConvertTo-Json), $utf8)
  }
  [IO.File]::WriteAllText((Join-Path $fixtureRoot 'app/lib/system_version.dart'), "const systemVersion = '1.2.1';`nconst minimumSupportedVersion = '0.0.0';", $utf8)
  $base.buildNumber = 7
  [IO.File]::WriteAllText((Join-Path $fixtureRoot 'version.json'), ($base | ConvertTo-Json), $utf8)
  $assets = @{windows='comic-setup.exe';android='app-release.apk';web='comic-web.zip';backend='comic-backend.zip'}
  $platforms = @{}
  foreach ($platform in $assets.Keys) {
    $platforms[$platform] = @{minimumSupportedVersion='0.0.0'; downloadUrl="https://github.com/100110001/comic/releases/download/v1.2.1/$($assets[$platform])"}
  }
  $initialManifest = @{
    latestVersion = '1.2.1'; minimumSupportedVersion = '0.0.0'; buildNumber = 7
    changeType = 'patch'; compatibilityNotes = '兼容'; releaseNotes = '初始'; platforms = $platforms
  } | ConvertTo-Json -Depth 4
  [IO.File]::WriteAllText((Join-Path $fixtureRoot 'releases/update.json'), $initialManifest, $utf8)
  Set-Location $fixtureRoot
  $env:GITHUB_OUTPUT = Join-Path $fixtureRoot 'assets/test-output'
  $env:GITHUB_STEP_SUMMARY = Join-Path $fixtureRoot 'assets/test-summary'
  git init --initial-branch=codex/test-release
  if ($LASTEXITCODE -ne 0) { throw '测试仓库初始化失败' }
  git config user.name '发布流程测试'
  git config user.email 'release-test@example.invalid'
  git config commit.gpgsign false
  git config tag.gpgsign false
  git add .
  git -c commit.gpgsign=false commit -m '初始化测试'
  if ($LASTEXITCODE -ne 0) { throw '测试初始提交失败' }
  git tag v1.2.1

  # 在临时仓库验证工作区、提交差异和新文件，不向真实 CI 摘要写测试结果。
  Copy-Item -LiteralPath (Join-Path $sourceRoot 'scripts/check-version.ps1') -Destination scripts/check-version.ps1
  $report = & ./scripts/check-version.ps1 6>&1
  Assert-True ("$report" -match '无需升级') '仅开发工具不应触发发版'
  $sample = Join-Path $fixtureRoot 'web/sample.ts'
  [IO.File]::WriteAllText($sample, 'export const value = 1;', $utf8)
  $report = & ./scripts/check-version.ps1 6>&1
  Assert-True ("$report" -match '需评估发版') '新增未跟踪产品文件不能漏掉'
  git add web/sample.ts
  $report = & ./scripts/check-version.ps1 -Impact minor 6>&1
  Assert-True ("$report" -match '1\.3\.0') '已暂存功能变更应建议次版本'
  Assert-True ("$report" -match '复核最低支持版本') '兼容升版也应提示复核门槛'
  git commit -qm '测试产品变更'
  if ($LASTEXITCODE) { throw '模拟产品提交失败' }
  $report = & ./scripts/check-version.ps1 -Committed -BaseRef v1.2.1 6>&1
  Assert-True ("$report" -match 'web/sample.ts') '已提交产品变更不能漏掉'
  $review = @{ Committed = $true; BaseRef = 'v1.2.1'; ReportToCI = $true }
  Expect-Failure { & ./scripts/check-version.ps1 @review -PullRequestBody '' } '产品改动应要求升版或说明原因'
  & ./scripts/check-version.ps1 @review -PullRequestBody "验证记录`n暂缓发版：用户要求与下次改动合并"
  Assert-True (!(Test-Path $env:GITHUB_OUTPUT)) '暂缓发版不能输出标签'

  $baseline = (Get-FileHash app/pubspec.yaml).Hash
  Expect-Failure { & ./scripts/release.ps1 -Version 1.2.2 -ChangeType major -CompatibilityNotes '兼容' -Notes '测试' } '错误版本级别应拒绝'
  Expect-Failure { & ./scripts/release.ps1 -Version 1.2.2 -ChangeType patch -CompatibilityNotes '兼容' -Notes '测试' -MinimumSupportedVersion 1.2.2 } '提高门槛未给原因应拒绝'
  Expect-Failure { & ./scripts/release.ps1 -Version 1.2.2 -ChangeType patch -CompatibilityNotes '兼容' -Notes '测试' -MinimumSupportedVersion 2.0.0 } '最低版本越界应拒绝'
  Assert-True ((Get-FileHash app/pubspec.yaml).Hash -eq $baseline) '拒绝非法参数前不能改写应用版本'

  & ./scripts/release.ps1 -Version 1.2.2 -ChangeType patch -CompatibilityNotes '兼容旧客户端' -Notes '测试补丁'
  Assert-True ((Get-Content app/pubspec.yaml -First 1) -eq 'version: 1.2.2+8') '构建号应递增'
  $rawManifest = Get-Content releases/update.json -Raw -Encoding UTF8
  Assert-True ($rawManifest -notmatch '[^\x00-\x7F]') '清单应转义非 ASCII 字符以兼容旧客户端'
  $manifest = $rawManifest | ConvertFrom-Json
  Assert-True ($manifest.releaseNotes -ceq '测试补丁') '更新说明应能还原中文'
  Assert-True ($manifest.compatibilityNotes -ceq '兼容旧客户端') '兼容性说明应能还原中文'
  Assert-True ($manifest.platforms.windows.minimumSupportedVersion -eq '0.0.0') '旧清单缺少最低版本时不应自动停用历史版本'
  Assert-True ($manifest.platforms.android.minimumSupportedVersion -eq '0.0.0') 'Android 最低版本应继承'
  & ./scripts/validate-release.ps1 -Version 1.2.2 -PreviousRef v1.2.1
  Assert-True (!(git tag --list v1.2.2)) '任务分支不得提前创建标签'
  Expect-Failure { & ./scripts/check-version.ps1 @review -PullRequestBody '暂缓发版：稍后再发布' } '暂缓声明与升级冲突必须拒绝'
  & ./scripts/check-version.ps1 @review -PullRequestBody '准备 1.2.2'
  Assert-True ((Get-Content $env:GITHUB_OUTPUT -Raw).Trim() -ceq 'tag=v1.2.2') '发布目标必须与已验证版本一致'
  $merged = git rev-parse HEAD
  $auto = @{
    Root = $fixtureRoot; Tag = 'v1.2.2'; MergeCommit = $merged
    PullRequestsJson = '[[{"merged_at":"2026-12-31","base":{"ref":"main"},"merge_commit_sha":"' + $merged + '"}]]'
    ReleasesJson = '[[{"tag_name":"v1.2.1","draft":false,"prerelease":false}]]'
  }
  $resolver = Join-Path $sourceRoot 'scripts/resolve-release.ps1'
  $pending = & $resolver @auto
  Assert-True ($pending.CreateTag -and $pending.Commit -ceq $merged) '首次发布应使用已合并提交'
  $unmerged = $auto.Clone()
  $unmerged.PullRequestsJson = '[[]]'
  Expect-Failure { & $resolver @unmerged } '直接推送不得自动创建标签'
  git tag v1.2.2 $merged
  Assert-True (!(& $resolver @auto).CreateTag) '重试不得重新创建同名标签'
  $report = & ./scripts/check-version.ps1 -Committed -BaseRef v1.2.1 6>&1
  Assert-True ("$report" -match '已从 1\.2\.1 更新至 1\.2\.2') '已升级时不应重复建议发版'
  Assert-True ("$report" -match '最低支持版本：0\.0\.0 → 0\.0\.0') '保持门槛也应展示前后值'
  $versionPath = Join-Path $fixtureRoot 'version.json'
  $originalVersion = [IO.File]::ReadAllText($versionPath)
  [IO.File]::WriteAllText($versionPath, '{"version":"1.0.0"}', $utf8)
  Expect-Failure { & ./scripts/check-version.ps1 } '版本倒退必须拒绝'
  [IO.File]::WriteAllText($versionPath, $originalVersion, $utf8)

  & ./scripts/release.ps1 -Version 1.3.0 -ChangeType minor -CompatibilityNotes '兼容协议，修复严重缺陷' -Notes '测试功能' -MinimumSupportedVersion 1.2.2 -MinimumSupportReason '修复旧版严重缺陷'
  Assert-True ((Get-Content app/pubspec.yaml -First 1) -eq 'version: 1.3.0+9') '跨次版本仍应递增构建号'
  & ./scripts/validate-release.ps1 -Version 1.3.0 -PreviousRef v1.2.2
  $report = & ./scripts/check-version.ps1 -Committed -BaseRef v1.2.2 6>&1
  Assert-True ("$report" -match '最低支持版本：0\.0\.0 → 1\.2\.2') '应区分系统版本和最低支持版本'
  Expect-Failure { & ./scripts/check-version.ps1 @review } '发版声明与基线不一致时必须重新核算'
  $auto.MergeCommit = git rev-parse HEAD
  $auto.PullRequestsJson = $auto.PullRequestsJson.Replace($merged, $auto.MergeCommit)
  Expect-Failure { & $resolver @auto } '同名标签已被其他提交占用时应拒绝'
  git tag v1.3.0
  Set-Content -LiteralPath 'Readme.md' -Value '只更新文档'
  git add Readme.md
  git commit -qm '补充文档'
  if ($LASTEXITCODE) { throw '模拟文档提交失败' }
  & ./scripts/check-version.ps1 -BaseRef v1.3.0 -Committed -ReportToCI -PullRequestBody ''
  Assert-True ((Get-Content $env:GITHUB_OUTPUT -Raw).Trim() -ceq 'tag=v1.2.2') '文档改动不能复用上次发布声明'

  Copy-Item releases/update.json assets/update.json
  [IO.File]::WriteAllBytes((Join-Path $fixtureRoot 'assets/comic-setup.exe'), [byte[]](1, 2, 3))
  Expect-Failure { & ./scripts/validate-release.ps1 -Version 1.3.0 -AssetDirectory assets } '缺少 APK 应阻止发布'
  [IO.File]::WriteAllBytes((Join-Path $fixtureRoot 'assets/app-release.apk'), [byte[]](1, 2, 3))
  Expect-Failure { & ./scripts/validate-release.ps1 -Version 1.3.0 -AssetDirectory assets } '缺少管理端与后端必须拒绝'
  foreach ($zip in @('comic-backend.zip','comic-web.zip')) {
    [IO.File]::WriteAllBytes((Join-Path $fixtureRoot "assets/$zip"), [byte[]](1, 2, 3))
  }
  & ./scripts/validate-release.ps1 -Version 1.3.0 -AssetDirectory assets
  [IO.File]::WriteAllText((Join-Path $fixtureRoot 'assets/update.json'), '{}', $utf8)
  Expect-Failure { & ./scripts/validate-release.ps1 -Version 1.3.0 -AssetDirectory assets } '远端清单不一致应阻止发布'
  Expect-Failure { & ./scripts/validate-release.ps1 -Version 1.3.1 } '标签与清单不同应阻止发布'

  # 模拟压缩合并：上一正式标签与目标发布提交没有祖先关系。
  $historyTree = git rev-parse 'v1.2.1^{tree}'
  $detachedHistory = git -c commit.gpgsign=false commit-tree $historyTree -m '独立的历史发版提交'
  if ($LASTEXITCODE -ne 0) { throw '构造非祖先发布失败' }
  git tag -f v1.2.1 $detachedHistory
  if ($LASTEXITCODE -ne 0) { throw '构造历史标签失败' }
  git merge-base --is-ancestor v1.2.1 v1.2.2
  Assert-True ($LASTEXITCODE -eq 1) '回归场景必须包含非祖先标签'
  $published = @(
    @{ tag_name = 'v1.1.2'; draft = $false; prerelease = $false },
    @{ tag_name = 'v1.2.1'; draft = $false; prerelease = $false },
    @{ tag_name = 'v1.3.0'; draft = $true; prerelease = $false },
    @{ tag_name = 'v2.0.0'; draft = $false; prerelease = $true },
    @{ tag_name = 'v1.9.0-beta.1'; draft = $false; prerelease = $false },
    @{ tag_name = 'v1.2.2'; draft = $true; prerelease = $false }
  )
  # 与 gh api --paginate --slurp 一致的多页结构。
  $pages = ConvertTo-Json -InputObject @(@($published[0]), @($published[1..5])) -Depth 5
  $selection = & (Join-Path $sourceRoot 'scripts/resolve-release.ps1') -Root $fixtureRoot -Tag v1.2.2 -ReleasesJson $pages
  Assert-True ($selection.PreviousTag -ceq 'v1.2.1') '应选择最高的较低正式稳定版本，不依赖祖先关系或 API 顺序'
  Assert-True ($selection.PreviousCommit -ceq $detachedHistory) '应固定上一标签解析出的提交'
  Assert-True ($selection.Commit -ceq (git rev-parse v1.2.2)) '目标源码应固定为现有标签提交'
  & (Join-Path $sourceRoot 'scripts/validate-release.ps1') -Root $fixtureRoot -Version 1.3.0 -PreviousRef $selection.PreviousCommit
  Expect-Failure { & (Join-Path $sourceRoot 'scripts/resolve-release.ps1') -Root $fixtureRoot -Tag '../main' -ReleasesJson $pages } '非法标签应拒绝'
  Expect-Failure { & (Join-Path $sourceRoot 'scripts/resolve-release.ps1') -Root $fixtureRoot -Tag v1.2.9 -ReleasesJson $pages } '不存在的目标标签应拒绝'
  Expect-Failure { & (Join-Path $sourceRoot 'scripts/resolve-release.ps1') -Root $fixtureRoot -Tag v1.2.2 -ReleasesJson '[]' } '没有上一正式版本应拒绝'
  $alreadyPublished = ConvertTo-Json -InputObject @(@{ tag_name = 'v1.2.2'; draft = $false; prerelease = $false })
  Expect-Failure { & (Join-Path $sourceRoot 'scripts/resolve-release.ps1') -Root $fixtureRoot -Tag v1.2.2 -ReleasesJson $alreadyPublished } '已公布的目标应拒绝覆盖'
  $newerPublished = ConvertTo-Json -InputObject @(@{ tag_name = 'v1.3.0'; draft = $false; prerelease = $false })
  Expect-Failure { & (Join-Path $sourceRoot 'scripts/resolve-release.ps1') -Root $fixtureRoot -Tag v1.2.2 -ReleasesJson $newerPublished } '已有更高正式版本应拒绝回退'
  $missingPrevious = ConvertTo-Json -InputObject @(@{ tag_name = 'v1.2.0'; draft = $false; prerelease = $false })
  Expect-Failure { & (Join-Path $sourceRoot 'scripts/resolve-release.ps1') -Root $fixtureRoot -Tag v1.2.2 -ReleasesJson $missingPrevious } '上一正式版本标签缺失应拒绝'
  git tag v1.2.0 v1.2.1
  if ($LASTEXITCODE -ne 0) { throw '构造版本不匹配标签失败' }
  Expect-Failure { & (Join-Path $sourceRoot 'scripts/resolve-release.ps1') -Root $fixtureRoot -Tag v1.2.2 -ReleasesJson $missingPrevious } '上一标签与应用版本不一致应拒绝'
  # 只在隔离仓库验证统一门槛，正式版本及最低版本仍由发版时指定。
  & ./scripts/release.ps1 -Version 2.0.0 -ChangeType major -CompatibilityNotes '测试旧协议不兼容' -Notes '模拟跨版本发布' -MinimumSupportedVersion 2.0.0 -MinimumSupportReason '测试旧版不再支持'
  & ./scripts/validate-release.ps1 -Version 2.0.0 -PreviousRef v1.3.0
  $manifest = Get-Content releases/update.json -Raw | ConvertFrom-Json
  foreach ($platform in $assets.Keys) {
    Assert-True ($manifest.platforms.$platform.minimumSupportedVersion -ceq '2.0.0') "$platform 应写入指定的强更门槛"
  }
  $webFile = Join-Path $fixtureRoot 'web/package.json'
  [IO.File]::WriteAllText($webFile, '{}', $utf8)
  Expect-Failure { & ./scripts/validate-release.ps1 -Version 2.0.0 } '管理端版本漂移必须拒绝'
  # 用相同的发布工具分别打包不可变的旧标签和 SQLite 标签。
  $packageScript = Join-Path $sourceRoot 'scripts/package-services.ps1'
  foreach ($dir in @('backend/src/db', 'backend/dist', 'web/dist/assets', 'old', 'current', 'incomplete')) {
    New-Item -ItemType Directory -Path (Join-Path $fixtureRoot $dir) -Force | Out-Null
  }
  foreach ($name in @('backend/pnpm-lock.yaml', 'backend/src/server.ts', 'backend/dist/server.js',
      'backend/dist/obsolete.js', 'backend/src/db/schema.sql', 'web/dist/index.html',
      'web/dist/assets/app.js', 'web/dist/assets/app.css')) {
    [IO.File]::WriteAllText((Join-Path $fixtureRoot $name), 'fixture', $utf8)
  }
  $version = Get-Content -LiteralPath 'version.json' -Raw | ConvertFrom-Json
  @{latestVersion=$version.version; minimumSupportedVersion=$version.minimumSupportedVersion} |
    ConvertTo-Json | Set-Content -LiteralPath 'web/dist/version.json'
  function Get-BackendEntries([string]$output) {
    & $packageScript -Root $fixtureRoot -OutputDirectory (Join-Path $fixtureRoot $output)
    $zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $fixtureRoot "$output/comic-backend.zip"))
    try { $zip.Entries.FullName } finally { $zip.Dispose() }
  }
  $old = Get-BackendEntries 'old'
  Assert-True ($old -contains 'dist/db/schema.sql' -and $old -contains 'dist/server.js') '旧标签重试须包含原结构文件'
  New-Item -ItemType Directory -Path 'backend/drizzle/meta' -Force | Out-Null
  [IO.File]::WriteAllText((Join-Path $fixtureRoot 'backend/drizzle/meta/_journal.json'),
    '{"entries":[{"tag":"0000_library"}]}', $utf8)
  Expect-Failure { Get-BackendEntries 'incomplete' } '迁移不完整不得回退旧布局'
  foreach ($name in @('0000_library.sql', 'unrelated.sql', 'meta/0000_snapshot.json')) {
    [IO.File]::WriteAllText((Join-Path $fixtureRoot "backend/drizzle/$name"), 'fixture', $utf8)
  }
  $current = Get-BackendEntries 'current'
  Assert-True ($current -contains 'drizzle/meta/_journal.json' -and $current -contains 'drizzle/0000_library.sql') '新版标签必须携带迁移和日志'
  Assert-True (!($current -match 'obsolete|schema.sql|snapshot|unrelated')) '不能打包无关资源'
  Write-Host '发布准备与资产校验集成测试通过（临时测试资产不是真实安装包）。'
  # 预期失败的 Git 调用不能让 Actions 将整组成功测试判为失败。
  $global:LASTEXITCODE = 0
} finally {
  $env:GITHUB_OUTPUT = $originalOutput
  $env:GITHUB_STEP_SUMMARY = $originalSummary
  Set-Location $originalLocation
  # 仅清理由本次测试生成、位于系统临时目录内的固定前缀目录。
  $resolvedFixture = [IO.Path]::GetFullPath($fixtureRoot)
  $resolvedTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
  if ($resolvedFixture.StartsWith($resolvedTemp, [StringComparison]::OrdinalIgnoreCase) -and
      [IO.Path]::GetFileName($resolvedFixture) -match '^comic-release-test-[0-9a-f]{32}$') {
    Remove-Item -LiteralPath $resolvedFixture -Recurse -Force
  }
}
