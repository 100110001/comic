# 从 app 目录运行。构建副本和每轮独立样本都留在 build 下，便于核对日志。
param([ValidateRange(1,20)][int]$Rounds=5)
$ErrorActionPreference='Stop'
if (!(Test-Path -LiteralPath 'test/windows_roadmap_probe.dart')) {throw '请从 app 目录执行'}
$base=Join-Path 'build' ('roadmap-probe-'+[guid]::NewGuid().ToString())
$target=Join-Path $base 'app'
foreach($file in @((git ls-files lib windows pubspec.yaml pubspec.lock .metadata analysis_options.yaml)) + @('test/windows_roadmap_probe.dart')){
  $dest=Join-Path $target $file
  New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
  Copy-Item -LiteralPath $file -Destination $dest
}
Push-Location $target
try {
  flutter pub get --offline
  if ($LASTEXITCODE -ne 0){throw '请先为 app 准备 Flutter 依赖缓存'}
  flutter build windows --release --no-pub --target=test/windows_roadmap_probe.dart
  if ($LASTEXITCODE -ne 0){throw 'Windows 测试程序构建失败'}
} finally {
  Pop-Location
}
$target=(Resolve-Path -LiteralPath $base).Path
Write-Output "日志目录 $target"
$previous=$env:COMIC_PROBE_DIR
try {
  $exe=Join-Path $target 'app/build/windows/x64/runner/Release/comic.exe'
  if(!(Test-Path -LiteralPath $exe)){throw '构建产物不存在'}
  Add-Type -AssemblyName System.Drawing
  for($round=1;$round -le $Rounds;$round++){
    $dir=New-Item -ItemType Directory -Path (Join-Path $target ([guid]::NewGuid().ToString()))
    $env:COMIC_PROBE_DIR=$dir.FullName
    $image=[Drawing.Bitmap]::new(800,1200)
    $graphics=[Drawing.Graphics]::FromImage($image)
    $graphics.Clear([Drawing.Color]::White)
    for($y=0;$y -lt 1200;$y+=20){$graphics.FillRectangle([Drawing.Brushes]::SteelBlue,0,$y,800,10)}
    $image.Save((Join-Path $dir.FullName 'sample.png'),[Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $image.Dispose()
    foreach($mode in 'online','offline'){
      $clock=[Diagnostics.Stopwatch]::StartNew()
      $process=Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
      $report=Join-Path $dir.FullName "$mode.log"
      if(!$process.WaitForExit(35000)){throw "超时 $($dir.FullName)"}
      Write-Output "$round $mode $($dir.Name) $($clock.ElapsedMilliseconds)"
      if($process.ExitCode -ne 0){Get-Content -LiteralPath $report -Tail 15; throw "返回 $($process.ExitCode)"}
      Get-Content -LiteralPath $report | Select-String 'PASS|RUN|COVER|FIRST|OPEN|PAGES|FRAMES|GET /update|GET /api/comics$|GET /api/chapters/1/images$'
    }
  }
} finally {
  $env:COMIC_PROBE_DIR=$previous
}
