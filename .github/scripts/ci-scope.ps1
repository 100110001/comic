param(
    [Parameter(Mandatory = $true)]
    [string]$BaseSha,
    [switch]$PullRequest
)

$ErrorActionPreference = 'Stop'
$appChanged = $false
$backendChanged = $false
$designChanged = $false

if ($PullRequest) {
    # 事件基准可能落后于 GitHub 实际检出的测试合并提交。
    $commit = @(git cat-file -p HEAD)
    if ($LASTEXITCODE -ne 0) {
        throw '无法读取 PR 测试合并提交。'
    }
    $parents = @()
    foreach ($line in $commit) {
        if ($line -eq '') { break }
        if ($line -match '^parent ([0-9a-f]{40})$') {
            $parents += $Matches[1]
        }
    }
    if ($parents.Count -ne 2) {
        throw 'PR 检查必须使用 GitHub 测试合并提交。'
    }
    $BaseSha = $parents[0]
}
if ($BaseSha -notmatch '^[0-9a-fA-F]{40}$') {
    throw 'CI 基准提交必须是完整的 Git SHA。'
}

if ($BaseSha -eq ('0' * 40)) {
    # 首次推送没有可比较的基准，执行全部检查。
    $appChanged = $true
    $backendChanged = $true
    $designChanged = $true
} else {
    git rev-parse --verify --quiet "$BaseSha`^{commit}" | Out-Null
    if ($LASTEXITCODE -ne 0) {
        git fetch --no-tags --depth=1 origin $BaseSha
        if ($LASTEXITCODE -ne 0) {
            throw '无法取得 CI 基准提交。'
        }
    }

    $changedFiles = @(git -c core.quotepath=false diff --name-only --no-renames $BaseSha HEAD --)
    if ($LASTEXITCODE -ne 0) {
        throw '无法读取 CI 变更范围。'
    }

    foreach ($file in $changedFiles) {
        if ($file -cmatch '^app/') {
            $appChanged = $true
            # 原型直接从 Flutter 工程加载字体和应用图标。
            if ($file -cmatch '^app/(?:assets/fonts|web/icons)/') {
                $designChanged = $true
            }
        } elseif ($file -cmatch '^backend/') {
            $backendChanged = $true
        } elseif ($file -cmatch '^design/') {
            $designChanged = $true
        } elseif ($file -cmatch '^web/') {
            # 保持管理端原有的跨端检查范围，原型不依赖管理端。
            $appChanged = $true
            $backendChanged = $true
        } elseif ($file -cmatch '^(?:(?i:Readme\.md)|AGENTS\.md|CHANGELOG\.md|(?:docs|specs|\.claude)/.*\.md)$') {
            # 仅明确的仓库文档免检，目录内的应用资源仍按项目检查。
            continue
        } else {
            # version.json、CI、共享配置和未知路径执行全部检查。
            $appChanged = $true
            $backendChanged = $true
            $designChanged = $true
        }
    }
}

$appOutput = $appChanged.ToString().ToLowerInvariant()
$backendOutput = $backendChanged.ToString().ToLowerInvariant()
$designOutput = $designChanged.ToString().ToLowerInvariant()
Write-Host "CI 范围：app=$appOutput，backend=$backendOutput，design=$designOutput"
if ($env:GITHUB_OUTPUT) {
    Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value "base=$BaseSha"
    Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value "app=$appOutput"
    Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value "backend=$backendOutput"
    Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value "design=$designOutput"
}
