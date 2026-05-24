@echo off
chcp 65001 >nul
echo ========================================
echo   学霸帝AI - Electron 打包
echo ========================================
echo.

cd /d "%~dp0\..\frontend"

echo [1/3] 检查 Node.js...
where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [错误] Node.js 未安装！
    echo 请从 https://nodejs.org 下载安装
    pause
    exit /b 1
)
echo [OK] Node.js 已安装

echo.
echo [2/3] 安装 Electron 依赖...
call npm install
if %ERRORLEVEL% neq 0 (
    echo [错误] npm install 失败！
    pause
    exit /b 1
)
echo [OK] 依赖安装完成

echo.
echo [3/3] 打包为 exe...
call npm run build
if %ERRORLEVEL% neq 0 (
    echo [错误] 打包失败！
    pause
    exit /b 1
)

echo.
echo ========================================
echo   打包完成！
echo   输出目录: %~dp0..\frontend\dist\
echo ========================================
pause
