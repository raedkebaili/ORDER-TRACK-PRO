@echo off
REM =============================================================================
REM OrderTrack Pro - One-Click Setup Script (Windows)
REM =============================================================================
REM Usage:  setup.bat
REM
REM This script will:
REM   1. Check prerequisites
REM   2. Auto-create .env from .env.example if missing
REM   3. Auto-create PostgreSQL database if missing
REM   4. Install npm dependencies
REM   5. Push database schema
REM   6. Start the development server
REM =============================================================================

setlocal enabledelayedexpansion

echo.
echo ╔══════════════════════════════════════════════════════╗
echo ║     OrderTrack Pro - Setup Script (Windows)          ║
echo ║     Plateforme de Suivi de Commandes                 ║
echo ╚══════════════════════════════════════════════════════╝
echo.

REM ── Step 1: Check Node.js ──────────────────────────
echo [1/6] Checking prerequisites...

where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed. Please install Node.js 18+ from https://nodejs.org
    pause
    exit /b 1
)
echo   [OK] Node.js found

where npm >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] npm is not installed.
    pause
    exit /b 1
)
echo   [OK] npm found

where psql >nul 2>&1
if %errorlevel% neq 0 (
    echo [WARN] psql not found in PATH. Checking common locations...
    if exist "C:\Program Files\PostgreSQL\16\bin\psql.exe" (
        set "PATH=C:\Program Files\PostgreSQL\16\bin;!PATH!"
        echo   [OK] Found PostgreSQL 16
    ) else if exist "C:\Program Files\PostgreSQL\15\bin\psql.exe" (
        set "PATH=C:\Program Files\PostgreSQL\15\bin;!PATH!"
        echo   [OK] Found PostgreSQL 15
    ) else if exist "C:\Program Files\PostgreSQL\14\bin\psql.exe" (
        set "PATH=C:\Program Files\PostgreSQL\14\bin;!PATH!"
        echo   [OK] Found PostgreSQL 14
    ) else (
        echo [ERROR] PostgreSQL not found. Please install from https://www.postgresql.org/download/
        pause
        exit /b 1
    )
)
echo   [OK] PostgreSQL found

echo.

REM ── Step 2: Auto-create .env ───────────────────────
echo [2/6] Setting up environment file...

if exist ".env" (
    echo   [OK] .env already exists
) else (
    if exist ".env.example" (
        copy .env.example .env >nul
        echo   [OK] .env created from .env.example
    ) else (
        (
            echo DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/otp_db
            echo JWT_SECRET=windows-dev-secret-change-in-production
            echo NEXT_PUBLIC_APP_URL=http://localhost:3000
        ) > .env
        echo   [OK] .env created with defaults
    )
)

echo.

REM ── Step 3: Auto-create database ───────────────────
echo [3/6] Setting up database...

REM Parse DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME from the actual
REM DATABASE_URL found in .env, instead of hardcoding "otp_db". This ensures
REM the database that gets created always matches what the app will use.
set "DB_HOST=127.0.0.1"
set "DB_PORT=5432"
set "DB_USER=postgres"
set "DB_PASSWORD=postgres"
set "DB_NAME=otp_db"

for /f "usebackq tokens=1,2 delims==" %%A in (`node -e "const fs=require('fs');const l=fs.readFileSync('.env','utf8').split(/\r?\n/).find(x=>x.startsWith('DATABASE_URL='));if(!l){process.exit(0)}const u=new URL(l.slice('DATABASE_URL='.length).trim());console.log('DB_HOST='+u.hostname);console.log('DB_PORT='+(u.port||5432));console.log('DB_USER='+decodeURIComponent(u.username));console.log('DB_PASSWORD='+decodeURIComponent(u.password));console.log('DB_NAME='+u.pathname.replace(/^\//,''));"`) do (
    set "%%A=%%B"
)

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

echo.

REM ── Step 4: Install dependencies ───────────────────
echo [4/6] Installing npm dependencies...
call npm install
echo   [OK] Dependencies installed
echo.

REM ── Step 5: Push database schema ───────────────────
echo [5/6] Pushing database schema...
call npx drizzle-kit push
echo   [OK] Database schema applied
echo.

REM ── Step 6: Start dev server ───────────────────────
echo [6/6] Starting development server...
echo.
echo ╔══════════════════════════════════════════════════════╗
echo ║  OrderTrack Pro is ready!                           ║
echo ║                                                      ║
echo ║  🌐  http://localhost:3000                           ║
echo ║  👤  admin                                           ║
echo ║  🔑  admin123                                        ║
echo ║                                                      ║
echo ║  Press Ctrl+C to stop                               ║
echo ╚══════════════════════════════════════════════════════╝
echo.

call npm run dev
pause
