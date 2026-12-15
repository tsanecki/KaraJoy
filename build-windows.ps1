$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Run-Checked($Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed: $LASTEXITCODE" }
}
Get-Command node.exe, npm.cmd -ErrorAction Stop | Out-Null
$vendor = Join-Path $PSScriptRoot 'vendor\ffmpeg'
if (!(Test-Path "$vendor\ffmpeg.exe") -or !(Test-Path "$vendor\ffprobe.exe")) {
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('karajoy-' + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $tmp | Out-Null
    try {
        Invoke-WebRequest -UseBasicParsing -Uri 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' -OutFile "$tmp\ffmpeg.zip"
        Expand-Archive "$tmp\ffmpeg.zip" "$tmp\unpacked"
        $root = Get-ChildItem "$tmp\unpacked" -Directory | Select-Object -First 1
        New-Item -ItemType Directory -Force -Path $vendor | Out-Null
        Copy-Item "$($root.FullName)\bin\ffmpeg.exe", "$($root.FullName)\bin\ffprobe.exe" $vendor
        Get-ChildItem $root.FullName -File | Copy-Item -Destination $vendor
    } finally { Remove-Item $tmp -Recurse -Force }
}
$env:KARAJOY_FFMPEG = "$vendor\ffmpeg.exe"
$env:KARAJOY_FFPROBE = "$vendor\ffprobe.exe"
Run-Checked $env:KARAJOY_FFMPEG @('-version')
Run-Checked $env:KARAJOY_FFPROBE @('-version')
Run-Checked 'npm.cmd' @('install')
Run-Checked 'npm.cmd' @('test')
Run-Checked 'npm.cmd' @('run','build:win')
Get-ChildItem dist -Filter '*.exe'
