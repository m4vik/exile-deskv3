<#
  One-click installer build for a fresh Windows PC.

  Installs what is missing, then runs Build-Installer.ps1:
    - Node.js 24 (portable, in %LOCALAPPDATA%\Programs, checksum-verified, no admin)
    - Rust (rustup, current user, no admin)
    - Visual Studio 2022 Build Tools with the C++ workload (needs one admin prompt)
  Then: git pull (if the folder is a clean clone), npm ci, tests, NSIS build,
  and opens the folder with the new installer.

  Options:
    -NoPull     do not update from GitHub first
    -SkipTests  build without running npm test
    -CheckOnly  only report what is installed and what is missing
#>
param([switch]$NoPull, [switch]$SkipTests, [switch]$CheckOnly)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest is very slow with the progress bar on PowerShell 5.1
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = $PSScriptRoot
$nodeVersion = '24.23.0'
$programs = Join-Path $env:LOCALAPPDATA 'Programs'
$nodeHome = Join-Path $programs "node-v$nodeVersion-win-x64"
$downloads = Join-Path $env:TEMP 'exile-desk-setup'
New-Item -ItemType Directory -Force -Path $downloads, $programs | Out-Null

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Ok($text) { Write-Host "    OK  $text" -ForegroundColor Green }
function Missing($text) { Write-Host "    --  $text" -ForegroundColor Yellow }

function Refresh-Path {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $extra = @($nodeHome, (Join-Path $env:USERPROFILE '.cargo\bin')) | Where-Object { Test-Path $_ }
    $env:Path = (@($extra) + $machine + $user) -join ';'
}

function Node-Major {
    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    if (!$node) { return 0 }
    $version = & $node.Source -v 2>$null
    if ($version -match '^v(\d+)\.') { return [int]$Matches[1] }
    return 0
}

function Find-Msvc {
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (!(Test-Path $vswhere)) { return $null }
    $path = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null
    if ($path) { return $path } else { return $null }
}

Refresh-Path

Step 'Проверка зависимостей'
$needNode = (Node-Major) -lt 24
$needRust = !(Get-Command cargo.exe -ErrorAction SilentlyContinue)
$needMsvc = !(Find-Msvc)
if ($needNode) { Missing 'Node.js 24+' } else { Ok "Node.js $(node -v)" }
if ($needRust) { Missing 'Rust' } else { Ok (cargo --version) }
if ($needMsvc) { Missing 'Visual Studio Build Tools (C++)' } else { Ok 'Visual Studio Build Tools (C++)' }
if ($CheckOnly) { return }

if ($needNode) {
    Step "Установка Node.js $nodeVersion (портативно, без прав администратора)"
    $archiveName = "node-v$nodeVersion-win-x64.zip"
    $upstream = "https://nodejs.org/dist/v$nodeVersion"
    $sums = Join-Path $downloads "node-$nodeVersion-SHASUMS256.txt"
    Invoke-WebRequest "$upstream/SHASUMS256.txt" -OutFile $sums
    $line = Select-String -LiteralPath $sums -Pattern "^([a-f0-9]{64})\s+$([regex]::Escape($archiveName))$"
    if (!$line) { throw "Нет контрольной суммы для $archiveName." }
    $archive = Join-Path $downloads $archiveName
    if (!(Test-Path $archive) -or (Get-FileHash $archive).Hash -ne $line.Matches[0].Groups[1].Value.ToUpper()) {
        Invoke-WebRequest "$upstream/$archiveName" -OutFile $archive
    }
    if ((Get-FileHash $archive).Hash -ne $line.Matches[0].Groups[1].Value.ToUpper()) { throw 'Контрольная сумма Node.js не совпала.' }
    Expand-Archive -LiteralPath $archive -DestinationPath $programs -Force
    # Keep it on the user PATH so later terminals find it too.
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (($userPath -split ';') -notcontains $nodeHome) {
        [Environment]::SetEnvironmentVariable('Path', (@($nodeHome) + ($userPath -split ';' | Where-Object { $_ })) -join ';', 'User')
    }
    Refresh-Path
    Ok "Node.js $(node -v)"
}

if ($needRust) {
    Step 'Установка Rust (rustup, для текущего пользователя)'
    $rustup = Join-Path $downloads 'rustup-init.exe'
    Invoke-WebRequest 'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe' -OutFile $rustup
    & $rustup -y --profile minimal --default-toolchain stable --default-host x86_64-pc-windows-msvc
    if ($LASTEXITCODE) { throw "rustup завершился с кодом $LASTEXITCODE." }
    Refresh-Path
    Ok (cargo --version)
}

if ($needMsvc) {
    Step 'Установка Visual Studio Build Tools 2022 (C++). Подтверди окно администратора Windows.'
    $workload = '--wait --passive --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended'
    if (Get-Command winget.exe -ErrorAction SilentlyContinue) {
        winget install --id Microsoft.VisualStudio.2022.BuildTools -e --source winget --accept-package-agreements --accept-source-agreements --override $workload
    } else {
        $bootstrapper = Join-Path $downloads 'vs_buildtools.exe'
        Invoke-WebRequest 'https://aka.ms/vs/17/release/vs_buildtools.exe' -OutFile $bootstrapper
        Start-Process -FilePath $bootstrapper -ArgumentList $workload -Verb RunAs -Wait
    }
    if (!(Find-Msvc)) { throw 'Build Tools не установились. Запусти скрипт ещё раз и подтверди окно администратора.' }
    Ok 'Visual Studio Build Tools (C++)'
}

Push-Location $root
try {
    if (!$NoPull -and (Test-Path (Join-Path $root '.git')) -and (Get-Command git.exe -ErrorAction SilentlyContinue)) {
        Step 'Обновление из GitHub'
        if (git status --porcelain) {
            Missing 'Есть локальные изменения — пропускаю git pull, собираю как есть.'
        } else {
            git pull --ff-only
            if ($LASTEXITCODE) { Missing 'git pull не прошёл — собираю текущую версию.' } else { Ok (git log -1 --format='%h %s') }
        }
    }

    Step 'Установка пакетов проекта (npm ci)'
    npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) { throw "npm ci завершился с кодом $LASTEXITCODE." }

    if (!$SkipTests) {
        Step 'Тесты'
        npm.cmd test
        if ($LASTEXITCODE) { throw 'Тесты не прошли — установщик не собран. Запусти с -SkipTests, если всё равно нужен.' }
    }

    Step 'Сборка установщика (первая сборка Rust идёт 5–15 минут)'
    & (Join-Path $root 'Build-Installer.ps1')

    $bundle = Join-Path $root 'src-tauri\target\installer\x86_64-pc-windows-msvc\release\bundle\nsis'
    $installer = Get-ChildItem -Path $bundle -Filter '*-setup.exe' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (!$installer) { throw "Сборка закончилась, но установщик не найден в $bundle." }
    Step 'Готово'
    Ok $installer.FullName
    Start-Process explorer.exe "/select,`"$($installer.FullName)`""
} finally {
    Pop-Location
}
