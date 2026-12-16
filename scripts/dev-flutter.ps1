#Requires -Version 7.2
param(
  [Parameter(Mandatory,Position=0)][ValidateSet('windows','flutter-web')][string]$Target,
  [Parameter(Mandatory,Position=1)][ValidatePattern('^[A-F0-9]{64}$')][string]$Workspace,
  [ValidateRange(1,65535)][int]$ApiPort
)

$ErrorActionPreference = 'Stop'
$created = $false
$stop = [Threading.EventWaitHandle]::new($false, 'ManualReset', "Local\Comic-$Workspace-$Target", [ref]$created)
try {
  if (!$created) { return }
  $device = if ($Target -eq 'windows') { 'windows' } else { 'chrome --web-hostname localhost --web-port 7357' }
  $options = if ($ApiPort) { " --dart-define=COMIC_DEV_SERVER=http://127.0.0.1:$ApiPort" } else { '' }
  $start = [Diagnostics.ProcessStartInfo]::new($env:ComSpec, "/d /c flutter.bat run -d $device$options")
  $start.WorkingDirectory = (Resolve-Path "$PSScriptRoot/../app").Path
  $start.UseShellExecute = $false
  $start.RedirectStandardInput = $true
  $run = [Diagnostics.Process]::Start($start)
  # 透传热重载快捷键，另一个终端也可通过 dev.ps1 stop 发出 q。
  while (!$run.WaitForExit(100)) {
    if ($stop.WaitOne(0)) {
      $run.StandardInput.Write('q')
      $run.WaitForExit()
      break
    }
    if ([Console]::KeyAvailable) {
      $run.StandardInput.Write([Console]::ReadKey($true).KeyChar)
    }
  }
  if ($run.ExitCode -ne 0) {
    Write-Warning "Flutter 启动或运行失败，退出码 $($run.ExitCode)"
    if (!$stop.WaitOne(0)) { [void](Read-Host '回车关闭') }
  }
} finally {
  if ($run) { $run.Dispose() }
  $stop.Dispose()
}
