$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$path = Join-Path $desktop 'Glyphian.lnk'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($path)
if ((Test-Path -LiteralPath $path) -and $link.WorkingDirectory -ne $root) { throw "Another shortcut already exists at $path" }
$link.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
$link.Arguments = '"{0}" "{1}"' -f (Join-Path $PSScriptRoot 'launch.vbs'),(Get-Command node.exe).Source
$link.WorkingDirectory = $root
$link.IconLocation = "$(Join-Path $root 'public\glyphian.ico'),0"
$link.Description = 'Glyphian Studio'
$link.Save()
Write-Output $path
