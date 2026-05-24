/**
 * 学霸帝AI - 预加载脚本
 * 安全桥接渲染进程和主进程
 */
const { contextBridge, ipcRenderer } = require('electron');

// Expose safe API to renderer
contextBridge.exposeInMainWorld('xuebaAPI', {
    // ===== 状态 =====
    getStatus: () => ipcRenderer.invoke('get-status'),
    getDownloadStatus: () => ipcRenderer.invoke('get-download-status'),
    isBackendReady: () => ipcRenderer.invoke('is-backend-ready'),

    // ===== 模型下载 =====
    startDownload: () => ipcRenderer.invoke('start-download'),
    cancelDownload: () => ipcRenderer.invoke('cancel-download'),

    // ===== 模型加载 =====
    loadModel: () => ipcRenderer.invoke('load-model'),

    // ===== 对话 =====
    chat: (message, images) => ipcRenderer.invoke('chat', { message, images }),
    cancel: () => ipcRenderer.invoke('cancel'),

    // ===== 文件 =====
    selectImages: () => ipcRenderer.invoke('select-images'),

    // ===== 系统 =====
    openModelsDir: () => ipcRenderer.invoke('open-models-dir'),
    getPaths: () => ipcRenderer.invoke('get-paths'),

    // ===== 事件监听 =====
    onBackendReady: (cb) => ipcRenderer.on('backend-ready', cb),
    onBackendRestarted: (cb) => ipcRenderer.on('backend-restarted', cb),
    removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel),
});
