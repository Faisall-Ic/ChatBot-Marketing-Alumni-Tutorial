@echo off
setlocal EnableExtensions
title Launcher ChatBot ALTO

REM Path default di PC Lantai 1; otomatis fallback ke folder repo jika dijalankan di PC lain
set "BASE_DIR=C:\Users\user\ChatBot\ChatBot-ALTO"
if not exist "%BASE_DIR%\Server" (
    for %%I in ("%~dp0..") do set "BASE_DIR=%%~fI"
)

set "SERVER_DIR=%BASE_DIR%\Server"
set "CLIENT_DIR=%BASE_DIR%\Client"
set "INFO_FILE=%~dp0Info-Login-Dashboard.txt"

if not exist "%SERVER_DIR%" (
    echo [ERROR] Folder Server tidak ditemukan: %SERVER_DIR%
    pause
    exit /b 1
)

if not exist "%CLIENT_DIR%" (
    echo [ERROR] Folder Client tidak ditemukan: %CLIENT_DIR%
    pause
    exit /b 1
)

REM 1. Jalankan Server (minimized) jika port 3000 belum aktif
netstat -ano | findstr /C:":3000 " | findstr /C:"LISTENING" >nul 2>&1
if errorlevel 1 (
    start "ALTO ChatBot - SERVER" /D "%SERVER_DIR%" /min cmd /k "title ALTO ChatBot - SERVER && npm start"
)

REM 2. Jalankan Client (minimized) jika port 5173 belum aktif
netstat -ano | findstr /C:":5173 " | findstr /C:"LISTENING" >nul 2>&1
if errorlevel 1 (
    start "ALTO ChatBot - CLIENT" /D "%CLIENT_DIR%" /min cmd /k "title ALTO ChatBot - CLIENT && npm run dev"
)

REM 3. Tunggu Client siap di port 5173 (maksimal 20 detik) agar browser tidak error
set /a COUNT=0
:WAIT_CLIENT
netstat -ano | findstr /C:":5173 " | findstr /C:"LISTENING" >nul 2>&1
if not errorlevel 1 goto OPEN_APPS
set /a COUNT+=1
if %COUNT% GEQ 20 goto OPEN_APPS
timeout /t 1 /nobreak >nul
goto WAIT_CLIENT

:OPEN_APPS
REM 4. Pastikan file info login Notepad tersedia
if not exist "%INFO_FILE%" (
    (
        echo ===================================================
        echo   INFO LOGIN DASHBOARD CHATBOT ALUMNI TUTORIAL
        echo ===================================================
        echo.
        echo Alamat Dashboard : http://localhost:5173
        echo Username         : admin
        echo Password         : altoadmin2026
        echo.
        echo ---------------------------------------------------
        echo CATATAN PENTING:
        echo 1. Jangan tutup 2 jendela terminal yang sedang
        echo    ter-minimize di taskbar ^("ALTO ChatBot - SERVER"
        echo    dan "ALTO ChatBot - CLIENT"^) selama bot aktif.
        echo 2. Jika halaman web belum muncul saat baru dibuka,
        echo    tunggu 3-5 detik lalu tekan F5 ^(Refresh^).
        echo 3. Jendela Notepad ini boleh ditutup setelah login.
        echo ===================================================
    ) > "%INFO_FILE%"
)

REM 5. Buka Dashboard di browser default dan buka info login di Notepad
start "" "http://localhost:5173"
start "" notepad.exe "%INFO_FILE%"

exit
