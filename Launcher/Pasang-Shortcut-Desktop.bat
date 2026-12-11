@echo off
setlocal
title Pasang Shortcut ChatBot ALTO di Desktop

set "SCRIPT_DIR=%~dp0"
if "%SCRIPT_DIR:~-1%"=="\" set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"
set "TARGET_BAT=%SCRIPT_DIR%\Nyalakan-ChatBot-ALTO.bat"

if not exist "%TARGET_BAT%" (
    echo [ERROR] File tidak ditemukan: %TARGET_BAT%
    pause
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$desktop = [Environment]::GetFolderPath('Desktop'); " ^
  "$lnk = $ws.CreateShortcut((Join-Path $desktop 'Nyalakan ChatBot ALTO.lnk')); " ^
  "$lnk.TargetPath = '%TARGET_BAT%'; " ^
  "$lnk.WorkingDirectory = '%SCRIPT_DIR%'; " ^
  "$lnk.WindowStyle = 7; " ^
  "$lnk.IconLocation = 'shell32.dll,13'; " ^
  "$lnk.Description = 'Menyalakan Server & Client ChatBot ALTO lalu membuka Dashboard'; " ^
  "$lnk.Save()"

if errorlevel 1 (
    echo [ERROR] Gagal membuat shortcut di Desktop.
    pause
    exit /b 1
)

echo.
echo ===========================================================
echo  Shortcut "Nyalakan ChatBot ALTO" berhasil dibuat di Desktop!
echo  Cukup double-click icon di Desktop untuk menyalakan sistem.
echo ===========================================================
echo.
pause
