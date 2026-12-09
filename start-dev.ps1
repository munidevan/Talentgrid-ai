# HireRank AI — Start All Local Services (MongoDB, Redis, FastAPI Backend, Vite Frontend)
$ErrorActionPreference = "Stop"

$mongoBin = "$env:LOCALAPPDATA\Programs\mongodb\bin\mongod.exe"
$mongoData = "$env:LOCALAPPDATA\Programs\mongodb\data"
$redisBin = "$env:LOCALAPPDATA\Programs\redis\redis-server.exe"
$nodeDir = "$env:LOCALAPPDATA\Programs\nodejs"

if (Test-Path $nodeDir) {
    $env:PATH = "$nodeDir;" + $env:PATH
}

if (Test-Path $mongoBin) {
    New-Item -ItemType Directory -Force -Path $mongoData | Out-Null
    Write-Host "Starting MongoDB on port 27017..." -ForegroundColor Cyan
    Start-Process -FilePath $mongoBin -ArgumentList "--dbpath", "`"$mongoData`"", "--port", "27017" -WindowStyle Minimized
}

if (Test-Path $redisBin) {
    Write-Host "Starting Redis on port 6379..." -ForegroundColor Cyan
    Start-Process -FilePath $redisBin -WindowStyle Minimized
}

Write-Host "Starting FastAPI Backend on http://localhost:8000 ..." -ForegroundColor Green
Start-Process -FilePath "python" -ArgumentList "-m", "uvicorn", "app.main:app", "--reload", "--host", "0.0.0.0", "--port", "8000" -WorkingDirectory "f:\Ai resume\backend"

Write-Host "Starting Vite Frontend on http://localhost:5173 ..." -ForegroundColor Green
Set-Location "f:\Ai resume\frontend"
npm.cmd run dev
