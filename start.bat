@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo [幻灯雷达] 正在创建虚拟环境...
  python -m venv .venv
)

call ".venv\Scripts\activate.bat"
python -m pip install -r requirements.txt
echo.
echo [幻灯雷达] 打开 http://127.0.0.1:8787
start "" "http://127.0.0.1:8787"
python -m uvicorn api.index:app --host 127.0.0.1 --port 8787
pause
