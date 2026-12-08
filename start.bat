@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "NO_OPEN=0"
set "MODE=start"
set "FORCE_BUILD=0"

for %%A in (%*) do (
  if /i "%%~A"=="--no-open" set "NO_OPEN=1"
  if /i "%%~A"=="--build" set "FORCE_BUILD=1"
  if /i "%%~A"=="dev" set "MODE=dev"
)

where node >nul 2>nul
if errorlevel 1 (
  echo [RoutePool] Error: Node.js is not installed or not on PATH.
  pause
  exit /b 1
)

if not exist "node_modules\next\dist\bin\next" (
  echo [RoutePool] Installing dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo [RoutePool] npm install failed.
    pause
    exit /b 1
  )
)

if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo [RoutePool] Created .env from .env.example.
  )
)

node -e "fetch('http://127.0.0.1:3000/api/health',{signal:AbortSignal.timeout(2500)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >nul 2>nul
if not errorlevel 1 (
  echo [RoutePool] Server is already running at http://localhost:3000
  if "%NO_OPEN%"=="0" start "" "http://localhost:3000"
  exit /b 0
)

node -e "const s=require('net').connect(3000,'127.0.0.1');s.on('connect',()=>{s.destroy();process.exit(1)});s.on('error',()=>process.exit(0));s.setTimeout(500,()=>{s.destroy();process.exit(0)})" >nul 2>nul
if errorlevel 1 (
  echo [RoutePool] Error: Port 3000 is already in use by another process.
  if "%NO_OPEN%"=="0" pause
  exit /b 1
)

if /i "%MODE%"=="dev" (
  if exist ".next\BUILD_ID" (
    echo [RoutePool] Clearing production .next before starting dev server...
    rmdir /s /q ".next" >nul 2>nul
  )
  echo [RoutePool] Starting Next.js dev server on http://localhost:3000 ...
  if "%NO_OPEN%"=="0" (
    node -e "const{spawn}=require('child_process');const c=spawn(process.execPath,['-e',\"(async()=>{for(let i=0;i<120;i++){try{const r=await fetch('http://127.0.0.1:3000/api/health');if(r.ok){require('child_process').execFile('cmd.exe',['/c','start','','http://localhost:3000']);return}}catch{}await new Promise(r=>setTimeout(r,500))}})()\"],{detached:true,stdio:'ignore'});c.unref()"
  )
  node "node_modules\next\dist\bin\next" dev -p 3000
  if errorlevel 1 (
    echo [RoutePool] Dev server exited with an error.
    pause
    exit /b 1
  )
  exit /b 0
)

if "%FORCE_BUILD%"=="1" (
  if exist ".next" (
    echo [RoutePool] Cleaning .next before rebuild...
    rmdir /s /q ".next" >nul 2>nul
  )
)

if not exist ".next\BUILD_ID" (
  if exist ".next" (
    echo [RoutePool] Clearing partial .next cache...
    rmdir /s /q ".next" >nul 2>nul
  )
  echo [RoutePool] Building RoutePool once for fast startup...
  node "node_modules\next\dist\bin\next" build
  if errorlevel 1 (
    echo [RoutePool] Production build failed.
    pause
    exit /b 1
  )
)

echo [RoutePool] Starting RoutePool server on http://localhost:3000 ...
if "%NO_OPEN%"=="0" (
  node -e "const{spawn}=require('child_process');const c=spawn(process.execPath,['-e',\"(async()=>{for(let i=0;i<60;i++){try{const r=await fetch('http://127.0.0.1:3000/api/health');if(r.ok){require('child_process').execFile('cmd.exe',['/c','start','','http://localhost:3000']);return}}catch{}await new Promise(r=>setTimeout(r,250))}})()\"],{detached:true,stdio:'ignore'});c.unref()"
)

node "node_modules\next\dist\bin\next" start -p 3000
if errorlevel 1 (
  echo [RoutePool] Server exited with an error.
  if "%NO_OPEN%"=="0" pause
  exit /b 1
)
