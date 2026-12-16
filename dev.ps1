#Requires -Version 7.2
param(
  [Parameter(Position=0, ValueFromRemainingArguments)]
  [string[]]$Targets
)

$ErrorActionPreference = 'Stop'
$choices = @('db', 'backend', 'web', 'windows', 'flutter-web')
if (!$Targets) {
  Write-Host '1 数据库和缓存  2 后端  3 管理端  4 Windows 阅读器  5 Flutter Web'
  $answer = Read-Host '输入编号或名称，多个用空格分隔（all 全部，status 状态，stop 停止，回车退出）'
  if (!$answer.Trim()) { return }
  $Targets = foreach ($item in ($answer.Trim() -split '[,，\s]+')) {
    if ($item -match '^[1-5]$') { $choices[[int]$item - 1] } else { $item }
  }
}
if ($Targets.Count -eq 1 -and $Targets[0] -eq 'all') { $Targets = $choices }
$control = $Targets.Count -eq 1 -and $Targets[0] -in 'stop','status'
if (!$control -and ($Targets | Where-Object { $_ -notin $choices })) {
  throw '请使用 db、backend、web、windows、flutter-web 的组合，或单独使用 all、stop、status。'
}

function Invoke-ComicCompose {
  $docker = (Get-Command docker.exe -ErrorAction SilentlyContinue).Source
  if (!$docker) { $docker = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin\docker.exe" }
  if (!(Test-Path -LiteralPath $docker)) { throw '未找到 Docker Desktop，请检查安装和 PATH。' }
  if (!$env:DOCKER_HOST -and (& $docker context show) -eq 'desktop-linux') {
    $desktop = & $docker desktop status --format json
    if ($LASTEXITCODE -eq 0 -and ($desktop | ConvertFrom-Json).Status -ne 'running') {
      throw 'Docker Desktop 的 Linux 引擎尚未运行，请先检查桌面端状态。'
    }
  }
  & $docker compose -f "$PSScriptRoot/compose.yaml" @args
  if ($LASTEXITCODE) { throw 'Compose 执行失败，请检查 Docker Desktop 的 Linux 引擎、端口与服务日志。' }
}

# 按工作区区分调试会话，停止操作只向本脚本创建的会话发送退出请求。
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData(
  [Text.Encoding]::UTF8.GetBytes($PSScriptRoot.ToLowerInvariant())))
$apiPort = 0
$clients = @()
foreach ($client in 'windows','flutter-web') {
  if (!$control -and $client -notin $Targets) { continue }
  $eventName = "Local\Comic-$hash-$client"
  $session = $null
  if ([Threading.EventWaitHandle]::TryOpenExisting($eventName, [ref]$session)) {
    try {
      if ('stop' -in $Targets) {
        [void]$session.Set()
        Write-Host "$client 已请求退出"
      } else { Write-Host "$client 已启动" }
    } finally { $session.Dispose() }
  } elseif ($control) {
    Write-Host "$client 未由本脚本启动"
  } else {
    if (!(Get-Command flutter.bat -ErrorAction SilentlyContinue)) { throw '请将本机 Flutter SDK 的 bin 目录加入 PATH。' }
    if ($client -eq 'flutter-web' -and 7357 -in [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port) {
      throw 'Flutter Web 固定端口 7357 正在使用，请先检查占用程序。'
    }
    $clients += $client
  }
}

if ('stop' -in $Targets) { Invoke-ComicCompose stop; return }
if ('status' -in $Targets) { Invoke-ComicCompose ps --all; return }
$services = @()
if ('db' -in $Targets) { $services += 'mysql','redis' }
if ('backend' -in $Targets) { $services += 'backend' }
if ('web' -in $Targets) { $services += 'web' }
if ($services) {
  Invoke-ComicCompose up -d --wait --wait-timeout 300 @services
}
if ('backend' -in $Targets -and $clients) {
  $address = Invoke-ComicCompose port backend 8888
  if ($address -notmatch '^127\.0\.0\.1:(\d+)$') { throw '无法确定开发后端的本机端口。' }
  $apiPort = [int]$Matches[1]
}
foreach ($client in $clients) {
  $arguments = @('-NoProfile', '-File', ('"' + $PSScriptRoot + '\scripts\dev-flutter.ps1"'), $client, $hash)
  if ($apiPort) { $arguments += '-ApiPort', $apiPort }
  # Flutter 热重载需要独立的交互终端。
  Start-Process -FilePath "$PSHOME\pwsh.exe" -ArgumentList $arguments -WorkingDirectory "$PSScriptRoot\app"
}
