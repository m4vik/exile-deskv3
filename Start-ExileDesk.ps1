$ErrorActionPreference = 'Stop'
$candidates = @(
    (Join-Path $PSScriptRoot 'src-tauri\target\installer\x86_64-pc-windows-msvc\release\exile-desk.exe')
    (Join-Path $PSScriptRoot 'src-tauri\target\release\exile-desk.exe')
    (Join-Path $PSScriptRoot 'src-tauri\target\preview\release\exile-desk.exe')
)
$newest = $candidates | ForEach-Object { Get-Item -LiteralPath $_ -ErrorAction SilentlyContinue } |
    Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
if (!$newest) { throw 'Build the desktop client first: npm run desktop -- build --no-bundle' }
$binary = $newest.FullName
$ready = $false
try { $null = Invoke-RestMethod 'http://127.0.0.1:4178/v1/leagues' -TimeoutSec 2; $ready = $true } catch {}
if (!$ready) {
    Start-Process -FilePath (Get-Command node.exe).Source -WorkingDirectory $PSScriptRoot -ArgumentList 'server/main.ts' -WindowStyle Hidden
}
$existing = Get-Process -Name 'exile-desk' -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -in $candidates -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($existing) {
    Add-Type -Name Window -Namespace ExileDesk -MemberDefinition @'
        [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ShowWindowAsync(System.IntPtr hwnd, int command);
        [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr hwnd);
'@
    $null = [ExileDesk.Window]::ShowWindowAsync($existing.MainWindowHandle, 9)
    $null = [ExileDesk.Window]::SetForegroundWindow($existing.MainWindowHandle)
} else {
    $client = Start-Process -FilePath $binary -WorkingDirectory $PSScriptRoot -PassThru
    if ($client.WaitForExit(3000)) { throw "Exile Desk exited during startup (code $($client.ExitCode))." }
}
