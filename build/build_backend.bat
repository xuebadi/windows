@echo off
chcp 65001 >nul
echo ========================================
echo   学霸帝AI - Python后端打包
echo ========================================
echo.

cd /d "%~dp0\..\backend"

echo [1/3] 安装后端依赖...
pip install -r requirements.txt --quiet
if %ERRORLEVEL% neq 0 (
    echo [错误] 依赖安装失败！
    pause
    exit /b 1
)
echo [OK] 依赖安装完成

echo.
echo [2/3] 安装 PyInstaller...
pip install pyinstaller --quiet
if %ERRORLEVEL% neq 0 (
    echo [错误] PyInstaller 安装失败！
    pause
    exit /b 1
)
echo [OK] PyInstaller 安装完成

echo.
echo [3/3] 打包为单个 exe...
pyinstaller ^
    --onefile ^
    --name "xueba_backend" ^
    --add-data "downloader.py;." ^
    --add-data "mnn_engine.py;." ^
    --add-data "requirements.txt;." ^
    --hidden-import mnn ^
    --hidden-import fastapi ^
    --hidden-import uvicorn ^
    --hidden-import python_multipart ^
    --hidden-import PIL ^
    --collect-all mnn ^
    server.py

if %ERRORLEVEL% neq 0 (
    echo [错误] 打包失败！
    pause
    exit /b 1
)

echo.
echo ========================================
echo   打包完成！
echo   输出目录: %~dp0..\backend\dist\
echo ========================================
pause
