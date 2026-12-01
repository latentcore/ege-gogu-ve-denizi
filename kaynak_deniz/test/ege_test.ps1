param([int]$MaxSec = 180, [string]$ExtraFile = '', [string]$Size = '1600,900', [string]$Shot = 'ege.png', [string]$Query = '?test', [int]$Port = 9341, [string]$SceneDir = '', [string]$Html = 'Ege_Gogu.html')
# Headless Edge with its own throwaway profile (never the user's browser), anti-throttling flags, CDP over a websocket.
# yollar bu betiğe göre: <kök>/kaynak_deniz/test/ege_test.ps1
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$out = Join-Path $root '_is\test'
New-Item -ItemType Directory -Force $out | Out-Null
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$url = 'file:///' + ($root -replace '\\', '/') + "/$Html$Query"
$prof = Join-Path $out 'edge_profil'
$proc = Start-Process -FilePath $edge -PassThru -WindowStyle Hidden -ArgumentList @('--headless=new', "--user-data-dir=$prof", '--no-first-run', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', "--remote-debugging-port=$Port", "--window-size=$Size", '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion', '--autoplay-policy=no-user-gesture-required', $url)
try {
  $ws = $null
  for ($i = 0; $i -lt 60 -and -not $ws; $i++) {
    Start-Sleep -Milliseconds 500
    try { $list = Invoke-RestMethod "http://127.0.0.1:$Port/json" -TimeoutSec 2; $ws = ($list | Where-Object { $_.type -eq 'page' } | Select-Object -First 1).webSocketDebuggerUrl } catch {}
  }
  if (-not $ws) { 'CDP baglanamadi'; return }
  $c = New-Object System.Net.WebSockets.ClientWebSocket
  $c.Options.KeepAliveInterval = [TimeSpan]::FromSeconds(20)
  $c.ConnectAsync([Uri]$ws, [Threading.CancellationToken]::None).Wait()
  $script:id = 0
  function Send-Cdp($method, $params) {
    $script:id++
    $msg = @{ id = $script:id; method = $method; params = $params } | ConvertTo-Json -Depth 6 -Compress
    $b = [Text.Encoding]::UTF8.GetBytes($msg)
    $c.SendAsync([ArraySegment[byte]]::new($b), 'Text', $true, [Threading.CancellationToken]::None).Wait()
    $buf = New-Object byte[] 16777216
    while ($true) {
      $ms = New-Object IO.MemoryStream
      do { $r = $c.ReceiveAsync([ArraySegment[byte]]::new($buf), [Threading.CancellationToken]::None).Result; $ms.Write($buf, 0, $r.Count) } while (-not $r.EndOfMessage)
      $o = [Text.Encoding]::UTF8.GetString($ms.ToArray()) | ConvertFrom-Json
      if ($o.method -eq 'Runtime.exceptionThrown') { $script:errs += ('HATA: ' + $o.params.exceptionDetails.exception.description + ' @' + $o.params.exceptionDetails.lineNumber) }
      if ($o.method -eq 'Runtime.consoleAPICalled') { $script:logs += ($o.params.type + ': ' + (($o.params.args | ForEach-Object { if ($_.value) { $_.value } else { $_.description } }) -join ' ')) }
      if ($o.id -eq $script:id) { return $o }
    }
  }
  $expr = @'
(() => { const E = window.EGE; const f = document.getElementById('fatal');
  const q = (id) => (document.getElementById(id) || {}).textContent || '';
  return JSON.stringify({ boot: q('bootMsg'), gone: document.getElementById('boot').classList.contains('gone'),
    fatal: f.classList.contains('on') ? (q('fatalMsg') + ' | ' + q('fatalLog')).slice(0, 2500) : '',
    running: !!(E && E.state.running), t: E ? +E.state.time.toFixed(1) : -1, fps: q('fps') }); })()
'@
  $script:errs = @(); $script:logs = @()
  $null = Send-Cdp 'Runtime.enable' @{}
  $null = Send-Cdp 'Page.reload' @{ ignoreCache = $true }
  $null = Send-Cdp 'Emulation.setFocusEmulationEnabled' @{ enabled = $true }
  $null = Send-Cdp 'Page.bringToFront' @{}
  $sw = [Diagnostics.Stopwatch]::StartNew(); $last = ''
  while ($sw.Elapsed.TotalSeconds -lt $MaxSec) {
    Start-Sleep -Seconds 3
    $r = Send-Cdp 'Runtime.evaluate' @{ expression = $expr; returnByValue = $true }
    $last = $r.result.result.value
    $s = $last | ConvertFrom-Json
    if ($s.fatal -or ($s.running -and $s.t -gt 1.0 -and $s.gone)) { break }
  }
  "ACILIS " + [int]$sw.Elapsed.TotalSeconds + " sn: " + $last
  if ($ExtraFile -and -not $s.fatal) {
    $r = Send-Cdp 'Runtime.evaluate' @{ expression = [IO.File]::ReadAllText($ExtraFile); returnByValue = $true; awaitPromise = $true }
    $raw = $r | ConvertTo-Json -Depth 8 -Compress
    'EK TEST: ' + $raw.Substring(0, [Math]::Min(6000, $raw.Length))
  }
  if ($SceneDir -and -not $s.fatal) {
    # every NN_name.js in the folder: evaluate (awaited), then screenshot to _is\test\NN_name.png
    Get-ChildItem -Path $SceneDir -Filter '*.js' | Sort-Object Name | ForEach-Object {
      $r = Send-Cdp 'Runtime.evaluate' @{ expression = [IO.File]::ReadAllText($_.FullName); returnByValue = $true; awaitPromise = $true }
      $v = if ($r.result.exceptionDetails) { 'ISTISNA ' + $r.result.exceptionDetails.exception.description } else { $r.result.result.value }
      $si = Send-Cdp 'Page.captureScreenshot' @{ format = 'png' }
      $sn = [IO.Path]::ChangeExtension($_.Name, '.png')
      [IO.File]::WriteAllBytes("$out\$sn", [Convert]::FromBase64String($si.result.data))
      ('SAHNE ' + $_.BaseName + ': ' + $v)
    }
  }
  Start-Sleep -Milliseconds 600
  $img = Send-Cdp 'Page.captureScreenshot' @{ format = 'png' }
  if ($script:errs.Count) { 'HATALAR:'; $script:errs | Select-Object -Unique | Select-Object -First 20 | ForEach-Object { '  ' + $_.Substring(0, [Math]::Min(900, $_.Length)) } } else { 'HATALAR: yok' }
  'KONSOL:'; $script:logs | Select-Object -Unique | Select-Object -First 25 | ForEach-Object { '  ' + $_.Substring(0, [Math]::Min(700, $_.Length)) }
  [IO.File]::WriteAllBytes("$out\$Shot", [Convert]::FromBase64String($img.result.data))
  "ekran: $out\$Shot"
} finally {
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*Ege_Gogu\_is\test\edge_profil*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
