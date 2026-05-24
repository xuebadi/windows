/**
 * 学霸帝AI - 渲染进程
 * 负责UI交互、消息发送、图片处理
 */

// ============ 状态 ============
const state = {
    messages: [],
    images: [],           // {id, data(base64), name}
    isGenerating: false,
    modelReady: false,
    downloadDone: false,
    modelLoading: false,
};

// ============ DOM 元素 ============
const $ = (id) => document.getElementById(id);
const $$ = (selector) => document.querySelectorAll(selector);

// ============ 初始化 ============
async function init() {
    console.log('[Renderer] Initializing...');

    // 检查后端状态
    await checkBackendStatus();

    // 设置事件监听
    setupEventListeners();

    // 启动状态轮询
    startStatusPolling();
}

async function checkBackendStatus() {
    try {
        const status = await window.xuebaAPI.getStatus();
        updateStatusUI(status);
    } catch (e) {
        console.error('[Renderer] Failed to get status:', e);
        setBackendStatus('offline');
    }
}

// ============ 状态轮询 ============
let pollTimer = null;
function startStatusPolling() {
    pollTimer = setInterval(async () => {
        try {
            const status = await window.xuebaAPI.getStatus();
            updateStatusUI(status);
        } catch (e) {
            setBackendStatus('offline');
        }
    }, 3000);
}

// ============ UI 更新 ============
function updateStatusUI(status) {
    if (!status) return;

    // 后端状态
    const backendStatus = status.status === 'ready' || status.status === 'loading'
        ? 'online'
        : status.status === 'offline' ? 'offline' : 'offline';
    setBackendStatus(backendStatus);

    // 模型状态
    if (status.status === 'ready') {
        setModelStatus('online', '已就绪');
        state.modelReady = true;
        hideLoadingModal();
    } else if (status.status === 'loading') {
        setModelStatus('loading', status.loading_progress + '%');
        state.modelLoading = true;
        showLoadingModal(status.loading_progress, status.status_message || '正在加载模型...');
    } else {
        setModelStatus('offline', '未加载');
        state.modelReady = false;
    }

    // 模型文件状态
    if (status.download?.llm?.done && status.download?.visual?.done) {
        setModelFilesStatus('online', '完整');
        state.downloadDone = true;
    } else if (status.download?.llm?.progress > 0 || status.download?.visual?.progress > 0) {
        setModelFilesStatus('loading', '下载中');
    } else if (status.llm_exists) {
        setModelFilesStatus('loading', '部分完整');
    } else {
        setModelFilesStatus('offline', '无');
    }

    // 检查是否需要显示下载弹窗
    const dlStatus = status.download;
    if (dlStatus && !dlStatus.llm?.done && !dlStatus.visual?.done) {
        // 下载中或未开始
        if (!state.downloadDone) {
            showDownloadModal();
            updateDownloadUI(dlStatus);
        }
    }
}

function setBackendStatus(status) {
    const el = $('backend-status');
    el.textContent = status === 'online' ? '在线' : '离线';
    el.className = `status-tag ${status}`;
}

function setModelStatus(status, text) {
    const el = $('model-status');
    el.textContent = text;
    el.className = `status-tag ${status}`;
}

function setModelFilesStatus(status, text) {
    const el = $('model-files-status');
    el.textContent = text;
    el.className = `status-tag ${status}`;
}

// ============ 下载弹窗 ============
function showDownloadModal() {
    $('download-modal').classList.remove('hidden');
}

function hideDownloadModal() {
    $('download-modal').classList.add('hidden');
}

function updateDownloadUI(dl) {
    if (!dl) return;

    const llm = dl.llm || {};
    const visual = dl.visual || {};

    // LLM progress
    const llmPct = llm.progress || 0;
    $('llm-progress-bar').style.width = llmPct + '%';
    $('llm-progress-pct').textContent = llmPct.toFixed(1) + '%';
    if (llm.total > 0) {
        const downloaded = formatSize(llm.downloaded || 0);
        const total = formatSize(llm.total || 0);
        $('llm-progress-text').textContent = `${downloaded} / ${total}`;
    } else {
        $('llm-progress-text').textContent = llm.done ? '✅ 完成' : '等待下载...';
    }

    // Visual progress
    const visPct = visual.progress || 0;
    $('visual-progress-bar').style.width = visPct + '%';
    $('visual-progress-pct').textContent = visPct.toFixed(1) + '%';
    if (visual.total > 0) {
        const downloaded = formatSize(visual.downloaded || 0);
        const total = formatSize(visual.total || 0);
        $('visual-progress-text').textContent = `${downloaded} / ${total}`;
    } else {
        $('visual-progress-text').textContent = visual.done ? '✅ 完成' : '等待下载...';
    }

    // Check if all done
    if (llm.done && visual.done) {
        hideDownloadModal();
        state.downloadDone = true;
    }
}

function formatSize(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// ============ 加载弹窗 ============
function showLoadingModal(progress = 0, text = '正在加载模型...') {
    $('loading-modal').classList.remove('hidden');
    $('model-load-progress').style.width = progress + '%';
    $('loading-text').textContent = text;
}

function hideLoadingModal() {
    $('loading-modal').classList.add('hidden');
}

// ============ 事件监听 ============
function setupEventListeners() {
    // ===== 下载按钮 =====
    $('btn-start-download').addEventListener('click', async () => {
        $('btn-start-download').classList.add('hidden');
        $('btn-cancel-download').classList.remove('hidden');

        // 开始下载
        await window.xuebaAPI.startDownload();

        // 轮询下载进度
        pollDownloadProgress();
    });

    $('btn-cancel-download').addEventListener('click', async () => {
        await window.xuebaAPI.cancelDownload();
        $('btn-cancel-download').classList.add('hidden');
        $('btn-start-download').classList.remove('hidden');
        $('llm-progress-text').textContent = '已取消';
        $('visual-progress-text').textContent = '已取消';
    });

    $('btn-close-modal').addEventListener('click', () => {
        hideDownloadModal();
    });

    // ===== 侧边栏按钮 =====
    $('btn-new-chat').addEventListener('click', () => {
        clearChat();
    });

    $('btn-open-models-dir').addEventListener('click', async () => {
        await window.xuebaAPI.openModelsDir();
    });

    $('btn-reload-model').addEventListener('click', async () => {
        if (state.modelLoading) return;
        showLoadingModal(0, '正在重新加载模型...');
        const result = await window.xuebaAPI.loadModel();
        if (!result.ready) {
            hideLoadingModal();
        }
    });

    // ===== 头部按钮 =====
    $('btn-toggle-images').addEventListener('click', () => {
        const area = $('image-preview-area');
        if (area.classList.contains('hidden') && state.images.length > 0) {
            area.classList.remove('hidden');
        } else {
            triggerImageSelect();
        }
    });

    // ===== 输入框 =====
    const input = $('message-input');

    // Auto-resize
    input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 120) + 'px';
    });

    // Send on Enter
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    // ===== 发送按钮 =====
    $('btn-send').addEventListener('click', sendMessage);

    // ===== 停止按钮 =====
    $('btn-stop').addEventListener('click', async () => {
        await window.xuebaAPI.cancel();
        setGeneratingState(false);
    });

    // ===== 附件按钮 =====
    $('btn-attach').addEventListener('click', triggerImageSelect);

    // ===== 文件输入 =====
    $('file-input').addEventListener('change', handleFileSelect);

    // ===== 清除图片 =====
    $('btn-clear-images').addEventListener('click', clearImages);

    // ===== 后端事件 =====
    window.xuebaAPI.onBackendReady(() => {
        console.log('[Renderer] Backend ready event');
        checkBackendStatus();
    });

    window.xuebaAPI.onBackendRestarted(() => {
        console.log('[Renderer] Backend restarted event');
        checkBackendStatus();
    });
}

// ============ 下载进度轮询 ============
let downloadPollTimer = null;
function pollDownloadProgress() {
    if (downloadPollTimer) clearInterval(downloadPollTimer);

    downloadPollTimer = setInterval(async () => {
        try {
            const status = await window.xuebaAPI.getDownloadStatus();
            updateDownloadUI({ llm: status.llm, visual: status.visual });

            if (status.all_done) {
                clearInterval(downloadPollTimer);
                downloadPollTimer = null;
                hideDownloadModal();
                // 开始加载模型
                showLoadingModal(0, '正在加载模型...');
                await window.xuebaAPI.loadModel();
            }
        } catch (e) {
            console.error('[Renderer] Download poll error:', e);
        }
    }, 2000);
}

// ============ 图片处理 ============
function triggerImageSelect() {
    $('file-input').click();
}

async function handleFileSelect(e) {
    const files = Array.from(e.target.files);
    for (const file of files) {
        await addImageFile(file);
    }
    e.target.value = '';
    updateImagePreview();
}

async function addImageFile(file) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            state.images.push({
                id: Date.now() + Math.random(),
                data: e.target.result.split(',')[1], // Remove data:image/... prefix
                name: file.name,
                mimeType: file.type,
            });
            resolve();
        };
        reader.readAsDataURL(file);
    });
}

function updateImagePreview() {
    const area = $('image-preview-area');
    const thumbs = $('image-thumbnails');
    const count = $('image-count');

    if (state.images.length === 0) {
        area.classList.add('hidden');
        return;
    }

    area.classList.remove('hidden');
    count.textContent = state.images.length;

    thumbs.innerHTML = state.images.map(img => `
        <div class="image-thumb" data-id="${img.id}">
            <img src="data:${img.mimeType};base64,${img.data}" alt="${img.name}">
            <button class="remove-btn" onclick="removeImage('${img.id}')">✕</button>
        </div>
    `).join('');
}

window.removeImage = function(id) {
    state.images = state.images.filter(img => img.id != id);
    updateImagePreview();
};

function clearImages() {
    state.images = [];
    updateImagePreview();
}

// ============ 聊天功能 ============
async function sendMessage() {
    const input = $('message-input');
    const text = input.value.trim();

    if (!text && state.images.length === 0) return;
    if (state.isGenerating || !state.modelReady) return;

    const message = text;
    input.value = '';
    input.style.height = 'auto';

    // Add user message
    addMessage('user', message, [...state.images]);
    clearImages();

    // Start generating
    setGeneratingState(true);

    try {
        const result = await window.xuebaAPI.chat(message, state.images.map(img => img.data));

        if (result.error) {
            addMessage('assistant', `⚠️ 发生错误: ${result.error}`);
        } else {
            addMessage('assistant', result.response || '（无响应）');
        }
    } catch (e) {
        addMessage('assistant', `⚠️ 网络错误: ${e.message}`);
    } finally {
        setGeneratingState(false);
    }
}

function addMessage(role, content, images = []) {
    state.messages.push({ role, content, images });

    // Hide welcome screen
    $('welcome-screen').classList.add('hidden');
    $('message-list').classList.remove('hidden');

    const list = $('message-list');

    const msgEl = document.createElement('div');
    msgEl.className = `message ${role}`;

    // Images
    let imagesHtml = '';
    if (images.length > 0) {
        imagesHtml = `<div class="message-images">
            ${images.map(img => `
                <img class="message-image-thumb" src="data:${img.mimeType};base64,${img.data}" alt="">
            `).join('')}
        </div>`;
    }

    // Avatar
    const avatar = role === 'assistant' ? '🤖' : '👤';

    msgEl.innerHTML = `
        <div class="message-avatar">${avatar}</div>
        <div class="message-content">
            <div class="message-bubble">
                ${imagesHtml}
                <div class="message-text">${escapeHtml(content)}</div>
            </div>
            <div class="message-time">${new Date().toLocaleTimeString()}</div>
        </div>
    `;

    list.appendChild(msgEl);
    scrollToBottom();
}

function clearChat() {
    state.messages = [];
    $('message-list').innerHTML = '';
    $('welcome-screen').classList.remove('hidden');
    $('message-list').classList.add('hidden');
}

function setGeneratingState(generating) {
    state.isGenerating = generating;

    const sendBtn = $('btn-send');
    const stopBtn = $('btn-stop');
    const sendIcon = $('send-icon');
    const sendSpinner = $('send-spinner');
    const hint = $('input-hint-text');

    if (generating) {
        sendBtn.classList.add('hidden');
        stopBtn.classList.remove('hidden');
        hint.textContent = '正在生成...';
    } else {
        sendBtn.classList.remove('hidden');
        stopBtn.classList.add('hidden');
        hint.textContent = '按 Enter 发送 · 支持上传图片';
    }
}

function scrollToBottom() {
    const container = $('chat-container');
    container.scrollTop = container.scrollHeight;
}

// ============ 工具函数 ============
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML
        .replace(/\n/g, '<br>')
        .replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');
}

// ============ 启动 ============
document.addEventListener('DOMContentLoaded', init);
