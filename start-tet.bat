@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ================================================
echo   HOI XUAN - DANG KHOI DONG SONG GAME NGAY TET
echo ================================================
if not exist "node_modules" (
  echo Dang cai dat goi phu thuoc lan dau...
  call npm install
)
if not exist "dist\client\index.html" (
  echo Dang dong goi ung dung...
  call npm run build
)
start "" "http://localhost:3001"
call npm start
pause
