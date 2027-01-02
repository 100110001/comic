# 在临时仓库中验证 push、PR 和跨目录移动的检查范围。
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$scopeScript = Join-Path $PSScriptRoot 'ci-scope.ps1'
$originalOutput = $env:GITHUB_OUTPUT
$temp = [IO.Path]::TrimEndingDirectorySeparator([IO.Path]::GetTempPath())
$repo = New-Item -ItemType Directory -Path (Join-Path $temp "comic-ci-scope-$([guid]::NewGuid().ToString('N'))")

function Assert-Scope([string]$base, [string[]]$expected, [switch]$PullRequest) {
    Set-Content -LiteralPath $env:GITHUB_OUTPUT -Value '' -NoNewline
    # 人为传入过时的事件基准，PR 必须改用测试合并提交的第一父提交。
    $eventBase = if ($PullRequest) { '0' * 40 } else { $base }
    & $scopeScript -BaseSha $eventBase -PullRequest:$PullRequest
    $output = Get-Content -LiteralPath $env:GITHUB_OUTPUT
    if ($output -cnotcontains "base=$base") { throw "基准错误：$output" }
    foreach ($project in 'app', 'backend', 'design') {
        $value = ($project -in $expected).ToString().ToLowerInvariant()
        if ($output -cnotcontains "$project=$value") { throw "应包含 $project=$value，实际为 $output" }
    }
}

Push-Location -LiteralPath $repo.FullName
try {
    git init --quiet
    git config user.name 'CI'
    git config user.email 'ci@example.invalid'
    git config commit.gpgSign false
    git config core.ignorecase false
    $env:GITHUB_OUTPUT = Join-Path $repo.FullName '.git/output'
    git commit --quiet --allow-empty -m '初始基准'
    $all = @('app', 'backend', 'design')
    Assert-Scope ('0' * 40) $all
    $cases = [ordered]@{
        'docs/说明.md' = @()
        'app/lib/main.dart' = @('app')
        'backend/src/index.ts' = @('backend')
        'web/index.html' = @('app', 'backend')
        'app/assets/fonts/font.ttf' = @('app', 'design')
        'app/web/icons/Icon-192.png' = @('app', 'design')
        'version.json' = $all
        '.github/workflows/ci.yml' = $all
        'unknown.txt' = $all
        'design/pnpm-lock.yaml' = @('design')
        'design/src/index.ts' = @('design')
    }
    foreach ($path in $cases.Keys) {
        $base = git rev-parse HEAD
        New-Item -ItemType File -Path $path -Force | Out-Null
        git add -- $path
        git commit --quiet -m $path
        Assert-Scope $base $cases[$path]
    }
    $base = git rev-parse HEAD
    git mv design/src/index.ts backend/src/moved.ts
    git commit --quiet -m '从原型移动到后端'
    Assert-Scope $base @('backend', 'design')
    $merge = git commit-tree (git write-tree) -p $base -p HEAD -m '模拟 PR 测试合并'
    git update-ref HEAD $merge
    Assert-Scope $base @('backend', 'design') -PullRequest
} finally {
    $env:GITHUB_OUTPUT = $originalOutput
    Pop-Location
    if ($repo.Parent.FullName -eq $temp -and $repo.Name -match '^comic-ci-scope-[0-9a-f]{32}$' -and
        (Resolve-Path -LiteralPath $repo.FullName).Path -eq $repo.FullName -and !(Get-Item -LiteralPath $repo.FullName).LinkType) {
        Remove-Item -LiteralPath $repo.FullName -Recurse -Force
    }
}
