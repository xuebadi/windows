# 🎓 学霸帝AI - 本地多模态助手

基于 **Qwen3.5-4B + MNN** 的本地AI助手，支持图文多模态理解，Windows x64 独立运行。

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | Electron 33 + 原生 HTML/CSS/JS |
| 后端 | Python 3.12 + FastAPI + Uvicorn |
| AI推理 | MNN LLM (Qwen3.5-4B-MNN) |
| 打包 | PyInstaller (后端) + electron-builder (前端) |

## 功能特性

- ✅ 首次运行自动下载主模型 (~8GB) + 视觉投影器 (~400MB)
- ✅ 断点续传下载，支持进度显示
- ✅ 文本对话（流式输出）
- ✅ 图片上传 + 多模态理解
- ✅ Markdown 代码/列表渲染
- ✅ 完全本地离线运行
- ✅ MNN 高效 CPU 推理

## 快速开始

### 1. 直接运行开发版

**Step 1: 安装后端依赖**
```batch
cd backend
pip install -r requirements.txt
pip install mnn
```

**Step 2: 启动后端**
```batch
python server.py
```

**Step 3: 启动前端（另开终端）**
```batch
cd frontend
npm install
npm start
```

### 2. 打包为 exe

**Step 1: 打包后端**
```batch
cd build
build_backend.bat
```

**Step 2: 打包前端**
```batch
cd build
build_electron.bat
```

输出目录：
- 后端: `backend/dist/xueba_backend.exe`
- 前端: `frontend/dist/win-unpacked/`

## 目录结构

```
xueba-emperor-mnn/
├── backend/
│   ├── server.py          # FastAPI HTTP服务
│   ├── mnn_engine.py      # MNN LLM 推理封装
│   ├── downloader.py      # 模型下载器（断点续传）
│   ├── config.json        # MNN 模型配置（运行时生成）
│   ├── requirements.txt   # Python 依赖
│   └── models/            # 模型文件存放目录
│       ├── llm.mnn.weight       # 主模型 (~8GB)
│       └── visual.mnn.weight     # 视觉投影器 (~400MB)
├── frontend/
│   ├── package.json      # Electron 配置
│   ├── main.js           # Electron 主进程
│   ├── preload.js        # 预加载脚本（IPC安全桥接）
│   ├── index.html        # 主页
│   ├── styles.css        # 样式（暗色主题）
│   ├── renderer.js       # 渲染进程逻辑
│   └── assets/           # 图标等资源
├── build/
│   ├── build_backend.bat  # 后端打包脚本
│   └── build_electron.bat # 前端打包脚本
└── SPEC.md               # 功能规格说明
```

## API 接口

| 接口 | 方法 | 说明 |
|------|------|------|
| `/api/status` | GET | 获取模型加载状态 |
| `/api/download-status` | GET | 获取下载进度 |
| `/api/start-download` | POST | 开始下载模型 |
| `/api/cancel-download` | POST | 取消下载 |
| `/api/chat` | POST | 发送对话（JSON body: `{message, images[]}`） |
| `/api/cancel` | POST | 取消当前生成 |
| `/api/load-model` | POST | 手动加载模型 |
| `/api/model-info` | GET | 获取模型信息 |

## 模型下载源

- **主模型**: https://modelscope.cn/models/MNN/Qwen3.5-4B-MNN/resolve/master/llm.mnn.weight
- **视觉投影器**: https://modelscope.cn/models/MNN/Qwen3.5-4B-MNN/resolve/master/visual.mnn.weight

## 系统要求

- Windows 10/11 x64
- 内存 ≥ 16GB（推荐）
- 磁盘可用空间 ≥ 20GB
- Python 3.12（开发/自行打包时需要）
- Node.js 18+（开发/自行打包时需要）

## 注意事项

1. **首次运行**: 需要下载约8.5GB模型，请确保网络畅通
2. **内存**: 4B模型在CPU上运行需要约12-16GB内存
3. **AMD显卡**: 当前使用CPU推理，AMD/Intel集显也可运行
4. **杀毒软件**: 首次运行时MNN的.pyd文件可能被误报，请添加信任

## 已知问题

- MNN 在 Windows 上仅支持 CPU 推理（GPU加速需 NVIDIA CUDA）
- 模型下载使用 HTTP Range 断点续传，curl/wget 用户代理避免被拦截
