!macro stop_bundled_market
  Push $0
  Push $1
  System::Call 'kernel32::SetEnvironmentVariableW(w "EXILE_DESK_INSTALL_RUNTIME", w "$INSTDIR\market-runtime\node.exe") i'
  nsExec::ExecToStack `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "$$ErrorActionPreference='Stop'; Get-Process -Name node -ErrorAction SilentlyContinue | Where-Object Path -EQ $$env:EXILE_DESK_INSTALL_RUNTIME | ForEach-Object { if (-not $$_.HasExited) { $$_.Kill(); if (-not $$_.WaitForExit(5000)) { exit 1 } } }"`
  Pop $0
  Pop $1
  System::Call 'kernel32::SetEnvironmentVariableW(w "EXILE_DESK_INSTALL_RUNTIME", p 0) i'
  ${If} $0 != 0
    Pop $1
    Pop $0
    MessageBox MB_ICONSTOP "Exile Desk: could not stop the local market server. Close it and retry." /SD IDOK
    Abort
  ${EndIf}
  Pop $1
  Pop $0
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro stop_bundled_market
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro stop_bundled_market
!macroend
