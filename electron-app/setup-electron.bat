@echo off
REM =============================================================================
REM OrderTrack Pro - Electron Setup & Build Script (Windows)
REM =============================================================================
REM Usage:
REM   setup-electron.bat                  Install deps ^& start Electron (PRODUCTION mode)
REM   setup-electron.bat dev              Install deps ^& start Electron (DEVELOPMENT mode, hot reload)
REM   setup-electron.bat build            Build Windows distributable (Setup + Portable)
REM   setup-electron.bat build:win-setup     Build ONLY the "Setup.exe" installer (NSIS)
REM   setup-electron.bat build:win-portable  Build ONLY the bootable "Portable.exe" (no install needed)
REM   setup-electron.bat build:win-all       Build BOTH Setup installer and Portable exe
REM =============================================================================

setlocal enabledelayedexpansion

set "MODE=%~1"
if "%MODE%"=="" set "MODE=start"

echo.
echo ================================================================
echo    OrderTrack Pro - Electron Desktop App (Windows)
echo ================================================================
echo.

REM ── Determine project root ───────────────────────────
set "SCRIPT_DIR=%~dp0"
pushd "%SCRIPT_DIR%.."
set "PROJECT_ROOT=%CD%"
popd

echo Project root: %PROJECT_ROOT%
echo.

REM ── Step 1: Ensure main project is set up ────────────
echo [1/4] Checking main project...

if not exist "%PROJECT_ROOT%\.env" (
    echo   .env not found, creating...
    if exist "%PROJECT_ROOT%\.env.example" (
        copy "%PROJECT_ROOT%\.env.example" "%PROJECT_ROOT%\.env" >nul
    ) else (
        (
            echo DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/otp_db
            echo JWT_SECRET=electron-desktop-app-secret-key-change-me
            echo NEXT_PUBLIC_APP_URL=http://localhost:3456
        ) > "%PROJECT_ROOT%\.env"
    )
    echo   [OK] .env created
) else (
    echo   [OK] .env exists
)

REM Parse DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME from DATABASE_URL
set "DB_HOST=127.0.0.1"
set "DB_PORT=5432"
set "DB_USER=postgres"
set "DB_PASSWORD=postgres"
set "DB_NAME=otp_db"

for /f "usebackq tokens=1,2 delims==" %%A in (`node -e "const fs=require('fs');const l=fs.readFileSync('%PROJECT_ROOT%/.env','utf8').split(/\r?\n/).find(x=>x.startsWith('DATABASE_URL='));if(!l){process.exit(0)}const u=new URL(l.slice('DATABASE_URL='.length).trim());console.log('DB_HOST='+u.hostname);console.log('DB_PORT='+(u.port||5432));console.log('DB_USER='+decodeURIComponent(u.username));console.log('DB_PASSWORD='+decodeURIComponent(u.password));console.log('DB_NAME='+u.pathname.replace(/^\//,''));"`) do (
    set "%%A=%%B"
)

echo   Checking database '%DB_NAME%'...
set PGPASSWORD=%DB_PASSWORD%
psql -h %DB_HOST% -p %DB_PORT% -U %DB_USER% -lqt 2>nul | findstr /c:"%DB_NAME%" >nul
if %errorlevel% equ 0 (
    echo   [OK] Database '%DB_NAME%' already exists
) else (
    echo   Creating database '%DB_NAME%'...
    createdb -h %DB_HOST% -p %DB_PORT% -U %DB_USER% %DB_NAME% 2>nul
    if %errorlevel% neq 0 (
        psql -h %DB_HOST% -p %DB_PORT% -U %DB_USER% -c "CREATE DATABASE %DB_NAME%;" 2>nul
    )
    echo   [OK] Database created
)
set PGPASSWORD=

if not exist "%PROJECT_ROOT%\node_modules" (
    echo   Installing main project dependencies...
    pushd "%PROJECT_ROOT%"
    call npm install
    popd
    echo   [OK] Dependencies installed
) else (
    echo   [OK] node_modules exists
)

echo   Pushing database schema...
pushd "%PROJECT_ROOT%"
call npx drizzle-kit push --force
popd
echo   [OK] Schema pushed
echo.

REM ── Step 2: Build Next.js (skip for dev mode) ────────
if /I not "%MODE%"=="dev" (
    echo [2/4] Building Next.js app ^(production^)...
    pushd "%PROJECT_ROOT%"
    call npm run build
    popd
    echo   [OK] Next.js build complete
) else (
    echo [2/4] Skipping build ^(development mode uses "next dev" with hot reload^)
)
echo.

REM ── Step 3: Install Electron deps ────────────────────
echo [3/4] Installing Electron dependencies...
cd /d "%SCRIPT_DIR%"
call npm install
echo   [OK] Electron dependencies installed
echo.

REM ── Step 4: Run or Build ─────────────────────────────
if /I "%MODE%"=="start" goto :run_prod
if /I "%MODE%"=="run" goto :run_prod
if /I "%MODE%"=="dev" goto :run_dev
if /I "%MODE%"=="build" goto :build_win_all
if /I "%MODE%"=="build:win-all" goto :build_win_all
if /I "%MODE%"=="build:win-setup" goto :build_win_setup
if /I "%MODE%"=="build:win-portable" goto :build_win_portable
if /I "%MODE%"=="build:all" goto :build_all_platforms

echo [ERROR] Unknown mode: %MODE%
echo Usage: setup-electron.bat [start^|dev^|build^|build:win-setup^|build:win-portable^|build:win-all^|build:all]
exit /b 1

:run_prod
echo [4/4] Starting Electron app ^(PRODUCTION mode^)...
echo.
echo ================================================================
echo   OrderTrack Pro Desktop - Mode: Production
echo   admin / admin123
echo   F1 = Aide sur les raccourcis clavier
echo   Fichier ^> Configuration reseau = mode multi-utilisateur
echo ================================================================
echo.
set ELECTRON_START_MODE=production
call npx electron .
goto :eof

:run_dev
echo [4/4] Starting Electron app ^(DEVELOPMENT mode, hot reload^)...
echo.
set ELECTRON_START_MODE=development
call npx electron .
goto :eof

:build_win_setup
echo [4/4] Building Windows Setup installer ^(NSIS^)...
echo   Produces: OrderTrack Pro-Setup-^<version^>-x64.exe
echo   Transportable: copy to any Windows PC and run to install (shortcuts + uninstaller included).
call npx electron-builder --win nsis
echo.
echo [OK] Setup installer built! Check dist-electron\ folder
goto :eof

:build_win_portable
echo [4/4] Building Windows Portable ^(bootable^) exe...
echo   Produces: OrderTrack Pro-Portable-^<version^>-x64.exe
echo   No installation required: copy anywhere ^(USB key, shared folder...^) and double-click to run.
call npx electron-builder --win portable
echo.
echo [OK] Portable exe built! Check dist-electron\ folder
goto :eof

:build_win_all
echo [4/4] Building BOTH Windows Setup installer AND Portable exe...
call npx electron-builder --win nsis portable
echo.
echo [OK] Windows builds complete! Check dist-electron\ folder for both .exe files
goto :eof

:build_all_platforms
echo [4/4] Building for all platforms ^(mac + win + linux^)...
call npx electron-builder --mac --win --linux
echo.
echo [OK] Multi-platform build complete!
goto :eof
