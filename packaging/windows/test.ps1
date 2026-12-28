# Installs silently, checks the shortcut really opens the editor, then uninstalls. Meant for a test machine.
param([string]$Setup)
$ErrorActionPreference = 'Stop'
$dir = "$env:LOCALAPPDATA\Programs\PixelEdit"
$link = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Pixel Edit.lnk"
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PixelEdit'
function Check($ok, $what) { if (-not $ok) { throw "FAILED: $what" }; Write-Host "ok: $what" }

$p = Start-Process (Resolve-Path $Setup) '/S' -Wait -PassThru
Check ($p.ExitCode -eq 0) 'installer finished'
Check (Test-Path "$dir\pixel-edit.html") 'editor installed'
Check ((Get-ItemProperty $key).DisplayName -eq 'Pixel Edit') 'listed in Installed apps'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
Write-Host "shortcut: $($s.TargetPath) $($s.Arguments)"
Check (Test-Path $s.TargetPath) 'shortcut points to a real browser'
Check ($s.Arguments -match '--app="(file:///[^"]+)"') 'shortcut opens an app window'
$url = $Matches[1]
$page = "$env:TEMP\pixel-edit-page.txt"
Start-Process $s.TargetPath "--headless=new --disable-gpu --user-data-dir=`"$env:TEMP\pe-profile`" --virtual-time-budget=4000 --dump-dom `"$url`"" -RedirectStandardOutput $page -Wait
Check ((Get-Content $page -Raw) -match 'Start something new') 'editor starts'

Start-Process "$dir\uninstall.exe" '/S' -Wait
for ($i = 0; $i -lt 20 -and (Test-Path $dir); $i++) { Start-Sleep -Milliseconds 500 }
Check (-not (Test-Path $dir) -and -not (Test-Path $link) -and -not (Test-Path $key)) 'uninstalled cleanly'
