$ErrorActionPreference = 'Stop'
# Builds Skybreak.zip (standalone) plus portal builds with the platform SDK injected.
# Zip entries use forward slashes so the archives unpack correctly on Linux servers.
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$root = $PSScriptRoot
$utf8 = New-Object Text.UTF8Encoding $false

function New-Zip($srcDir, $zipPath) {
  if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
  $src = (Resolve-Path $srcDir).Path.TrimEnd('\')
  $zip = [IO.Compression.ZipFile]::Open($zipPath, 'Create')
  try {
    Get-ChildItem $src -Recurse -File | Where-Object { $_.Name -notin @('CANDIDATES.md', 'sources.json') } | ForEach-Object {
      $rel = $_.FullName.Substring($src.Length + 1).Replace('\', '/')
      [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, 'Optimal')
    }
  } finally { $zip.Dispose() }
}

$targets = @{
  Poki       = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js'
  CrazyGames = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'
}
New-Zip "$root/build" "$root/Skybreak.zip"
foreach ($name in $targets.Keys) {
  $dir = "$root/release/$name"
  if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  Copy-Item "$root/build/*" $dir -Recurse
  $tag = '<script src="' + $targets[$name] + '"></script>'
  $html = [IO.File]::ReadAllText("$root/build/index.html", $utf8).Replace('</title>', "</title>$tag")
  [IO.File]::WriteAllText("$dir/index.html", $html, $utf8)
  New-Zip $dir "$root/Skybreak-$name.zip"
}
Write-Host 'Built Skybreak.zip, Skybreak-Poki.zip, Skybreak-CrazyGames.zip'
