/**
 * 学霸帝AI - Electron 主进程
 * 负责：窗口管理、IPC、Python后端启动/通信
 */
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, nativeImage } = require('electron');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');

// ============ 全局状态 ============
let mainWindow = null;
let backendProcess = null;
let backendReady = false;
let backendPort = 8765;
let tray = null;

// 资源路径
const isDev = !app.isPackaged;
const RESOURCE_PATH = isDev
    ? path.join(__dirname, '..')
    : path.join(process.resourcesPath);
const BACKEND_DIR = isDev
    ? path.join(__dirname, '..', 'backend')
    : path.join(process.resourcesPath, 'backend');
const MODELS_DIR = path.join(BACKEND_DIR, 'models');

// ============ 日志 ============
function log(...args) {
    const ts = new Date().toISOString();
    console.log(`[Main][${ts}]`, ...args);
}

function logError(...args) {
    const ts = new Date().toISOString();
    console.error(`[Main-ERR][${ts}]`, ...args);
}

// ============ 后端管理 ============
function startBackend() {
    return new Promise((resolve, reject) => {
        log('Starting backend... isPackaged:', app.isPackaged);

        let exePath, args, cwdDir;

        if (app.isPackaged) {
            // 打包模式: 直接运行 xueba_backend.exe
            exePath = path.join(process.resourcesPath, 'backend', 'xueba_backend.exe');
            args = [];
            cwdDir = path.join(process.resourcesPath, 'backend');
        } else {
            // 开发模式: python server.py
            const pythonExe = process.platform === 'win32' ? 'python' : 'python3';
            exePath = pythonExe;
            args = [path.join(BACKEND_DIR, 'server.py')];
            cwdDir = BACKEND_DIR;
        }

        log('Backend exe:', exePath);
        log('Backend cwd:', cwdDir);

        if (!fs.existsSync(exePath)) {
            logError('Backend executable not found:', exePath);
            reject(new Error(`Backend not found at: ${exePath}`));
            return;
        }

        // Start backend process
        backendProcess = spawn(exePath, args, {
            cwd: cwdDir,
            env: {
                ...process.env,
                XUEBA_PORT: String(backendPort),
                PYTHONIOENCODING: 'utf-8',
            },
            detached: false,
            stdio: ['pipe', 'pipe', 'pipe'],
        });

        backendProcess.stdout.on('data', (data) => {
            const lines = data.toString().split('\n').filter(l => l.trim());
            lines.forEach(l => log('[Python]', l));
        });

        backendProcess.stderr.on('data', (data) => {
            const lines = data.toString().split('\n').filter(l => l.trim());
            lines.forEach(l => logError('[Python-ERR]', l));
        });

        backendProcess.on('error', (err) => {
            logError('Backend process error:', err.message);
            backendReady = false;
        });

        backendProcess.on('exit', (code) => {
            log('Backend exited with code:', code);
            backendReady = false;
        });

        // Wait for backend to be ready (poll health endpoint)
        let attempts = 0;
        const maxAttempts = 30;

        function checkBackend() {
            attempts++;
            const req = http.get(`http://127.0.0.1:${backendPort}/`, (res) => {
                log('Backend is ready!');
                backendReady = true;
                resolve(true);
            });

            req.on('error', (err) => {
                if (attempts >= maxAttempts) {
                    logError('Backend failed to start after', maxAttempts, 'attempts');
                    reject(err);
                } else {
                    setTimeout(checkBackend, 1000);
                }
            });

            req.end();
        }

        setTimeout(checkBackend, 2000);
    });
}

function stopBackend() {
    if (backendProcess) {
        log('Stopping backend...');
        backendProcess.kill('SIGTERM');
        setTimeout(() => {
            if (backendProcess) {
                backendProcess.kill('SIGKILL');
            }
        }, 3000);
        backendProcess = null;
        backendReady = false;
    }
}

// ============ API 调用 ============
function apiRequest(method, endpoint, body = null) {
    return new Promise((resolve, reject) => {
        if (!backendReady) {
            reject(new Error('Backend not ready'));
            return;
        }

        const postData = body ? JSON.stringify(body) : null;
        const options = {
            hostname: '127.0.0.1',
            port: backendPort,
            path: endpoint,
            method: method,
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
        };

        if (postData) {
            options.headers['Content-Length'] = Buffer.byteLength(postData);
        }

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    resolve(json);
                } catch {
                    resolve(data);
                }
            });
        });

        req.on('error', (err) => reject(err));
        if (postData) req.write(postData);
        req.end();
    });
}

// ============ 窗口创建 ============
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1100,
        height: 750,
        minWidth: 800,
        minHeight: 600,
        title: '🎓 学霸帝AI',
        backgroundColor: '#0d1117',
        show: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js'),
            sandbox: false,
        },
    });

    mainWindow.loadFile(path.join(__dirname, 'index.html'));

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        log('Main window ready');
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    mainWindow.on('close', (e) => {
        if (process.platform === 'darwin') {
            e.preventDefault();
            mainWindow.hide();
        }
    });

    // Create application menu
    const menuTemplate = [
        {
            label: '文件',
            submenu: [
                { label: '重启后端', click: () => restartBackend() },
                { type: 'separator' },
                { label: '退出', click: () => { app.quit(); } },
            ],
        },
        {
            label: '编辑',
            submenu: [
                { role: 'undo' },
                { role: 'redo' },
                { type: 'separator' },
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
                { role: 'selectAll' },
            ],
        },
        {
            label: '视图',
            submenu: [
                { role: 'reload' },
                { role: 'toggleDevTools' },
                { type: 'separator' },
                { role: 'resetZoom' },
                { role: 'zoomIn' },
                { role: 'zoomOut' },
            ],
        },
        {
            label: '帮助',
            submenu: [
                { label: '关于', click: () => showAbout() },
            ],
        },
    ];

    const menu = Menu.buildFromTemplate(menuTemplate);
    Menu.setApplicationMenu(menu);
}

async function restartBackend() {
    stopBackend();
    try {
        await startBackend();
        mainWindow?.webContents.send('backend-restarted');
    } catch (e) {
        dialog.showErrorBox('后端启动失败', e.message);
    }
}

function showAbout() {
    dialog.showMessageBox(mainWindow, {
        type: 'info',
        title: '关于 学霸帝AI',
        message: '🎓 学霸帝AI - 本地多模态助手',
        detail: `版本: 1.0.0\n模型: Qwen3.5-4B-MNN\n推理引擎: MNN\n\n基于阿里MNN推理框架的本地AI助手，支持图文多模态理解。`,
    });
}

// ============ IPC 处理器 ============
function setupIPC() {
    // 获取状态
    ipcMain.handle('get-status', async () => {
        try {
            return await apiRequest('GET', '/api/status');
        } catch {
            return { error: 'Backend not available', status: 'offline' };
        }
    });

    // 获取下载状态
    ipcMain.handle('get-download-status', async () => {
        try {
            return await apiRequest('GET', '/api/download-status');
        } catch {
            return { error: 'Backend not available' };
        }
    });

    // 开始下载
    ipcMain.handle('start-download', async () => {
        try {
            return await apiRequest('POST', '/api/start-download');
        } catch {
            return { error: 'Failed to start download' };
        }
    });

    // 取消下载
    ipcMain.handle('cancel-download', async () => {
        try {
            return await apiRequest('POST', '/api/cancel-download');
        } catch {
            return { error: 'Failed to cancel download' };
        }
    });

    // 加载模型
    ipcMain.handle('load-model', async () => {
        try {
            return await apiRequest('POST', '/api/load-model');
        } catch {
            return { error: 'Failed to load model' };
        }
    });

    // 聊天
    ipcMain.handle('chat', async (event, { message, images }) => {
        try {
            return await apiRequest('POST', '/api/chat', { message, images });
        } catch {
            return { error: 'Failed to send message' };
        }
    });

    // 取消生成
    ipcMain.handle('cancel', async () => {
        try {
            return await apiRequest('POST', '/api/cancel');
        } catch {
            return { error: 'Failed to cancel' };
        }
    });

    // 选择图片文件
    ipcMain.handle('select-images', async () => {
        const result = await dialog.showOpenDialog(mainWindow, {
            properties: ['openFile', 'multiSelections'],
            filters: [
                { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'] }
            ],
        });
        return result.filePaths;
    });

    // 获取后端就绪状态
    ipcMain.handle('is-backend-ready', () => backendReady);

    // 打开模型目录
    ipcMain.handle('open-models-dir', () => {
        if (fs.existsSync(MODELS_DIR)) {
            shell.openPath(MODELS_DIR);
        }
    });

    // 获取路径
    ipcMain.handle('get-paths', () => ({
        backendDir: BACKEND_DIR,
        modelsDir: MODELS_DIR,
        isDev,
    }));
}

// ============ 应用生命周期 ============
app.whenReady().then(async () => {
    log('App ready, initializing...');
    setupIPC();
    createWindow();

    // Start backend
    try {
        await startBackend();
        mainWindow?.webContents.send('backend-ready');
    } catch (e) {
        logError('Failed to start backend:', e.message);
        dialog.showErrorBox('后端启动失败',
            `无法启动后端服务:\n${e.message}\n\n请确保安装包完整，或联系开发者。`);
    }

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    stopBackend();
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('before-quit', () => {
    stopBackend();
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
    logError('Uncaught exception:', err.message);
    dialog.showErrorBox('应用错误', err.message);
});

process.on('unhandledRejection', (reason) => {
    logError('Unhandled rejection:', reason);
});
