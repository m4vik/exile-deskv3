$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    & $compiler /nologo /codepage:65001 /target:winexe /reference:System.Web.Extensions.dll /out:ExileDesk.exe *.cs
    if ($LASTEXITCODE) { throw 'Compilation failed' }
} finally {
    Pop-Location
}
