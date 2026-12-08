$ErrorActionPreference = 'Stop'
$runtimeVersion = '24.14.1'
$archiveName = "node-v$runtimeVersion-win-x64.zip"
$upstream = "https://nodejs.org/dist/v$runtimeVersion"
$assets = Join-Path $PSScriptRoot 'src-tauri/target/installer-assets'
$runtime = Join-Path $assets 'market-runtime'
$archive = Join-Path $assets $archiveName

New-Item -ItemType Directory -Force -Path $runtime | Out-Null
$checksumFile = Join-Path $assets 'SHASUMS256.txt'
if (!(Test-Path -LiteralPath $checksumFile)) {
    Invoke-WebRequest "$upstream/SHASUMS256.txt" -OutFile $checksumFile
}
$escapedArchiveName = [regex]::Escape($archiveName)
$hashLine = Select-String -LiteralPath $checksumFile -Pattern "^([a-f0-9]{64})\s+$escapedArchiveName$"
if (!$hashLine) { throw "No checksum found for $archiveName." }
$expectedHash = $hashLine.Matches[0].Groups[1].Value
if (!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive).Hash -ne $expectedHash) {
    $download = "$archive.download"
    Invoke-WebRequest "$upstream/$archiveName" -OutFile $download
    if ((Get-FileHash -LiteralPath $download).Hash -ne $expectedHash) { throw "Invalid checksum for $archiveName." }
    Move-Item -LiteralPath $download -Destination $archive -Force
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    foreach ($asset in @{ 'node.exe' = 'node.exe'; 'LICENSE' = 'NODE-LICENSE.txt' }.GetEnumerator()) {
        $entry = $zip.GetEntry("node-v$runtimeVersion-win-x64/$($asset.Key)")
        if (!$entry) { throw "Missing $($asset.Key) in Node.js distribution." }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $runtime $asset.Value), $true)
    }
} finally {
    $zip.Dispose()
}

New-Item -ItemType Directory -Force -Path (Join-Path $runtime 'server') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $runtime 'shared') | Out-Null
foreach ($file in 'package.json','package-lock.json','server/main.ts','server/store.ts','shared/market.ts','shared/marketBar.ts','shared/investments.ts','shared/flipIdeas.ts','shared/itemInfo.ts','shared/trade2Leagues.json','shared/tradeRateLimit.ts') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination (Join-Path $runtime $file) -Force
}
# New id for every build. The app stops a market server left running by an older install when the id differs.
[guid]::NewGuid().ToString() | Set-Content -LiteralPath (Join-Path $runtime 'build-id.txt') -Encoding ascii -NoNewline
npm.cmd ci --prefix $runtime --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline
if ($LASTEXITCODE) { throw "Failed to prepare runtime dependencies ($LASTEXITCODE)." }

$env:CARGO_TARGET_DIR = Join-Path $PSScriptRoot 'src-tauri/target/installer'
Push-Location $PSScriptRoot
try {
    npm.cmd run desktop -- build --target x86_64-pc-windows-msvc --config src-tauri/tauri.installer.conf.json --bundles nsis
    if ($LASTEXITCODE) { throw "NSIS build failed ($LASTEXITCODE)." }
} finally {
    Pop-Location
}
