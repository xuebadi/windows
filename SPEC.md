# 🎓 学霸帝AI - 本地多模态助手 SPEC

## 1. 项目概览
- **名称**: 学霸帝AI-本地多模态助手
- **类型**: 桌面AI助手应用
- **核心**: Qwen3.5-4B + MNN推理引擎，支持图文多模态
- **目标用户**: 需要本地离线AI助手的用户

## 2. 技术架构
- **后端**: Python 3.12 + FastAPI + MNN LLM API
- **前端**: Electron 33 + HTML/CSS/JS (无框架，原生轻量)
- **通信**: HTTP (FastAPI) + SSE 流式响应
- **打包**: PyInstaller (Python后端) + electron-builder (Electron)

## 3. 功能列表
### 核心功能
- [x] 首次运行自动下载主模型 (llm.mnn.weight, ~8GB)
- [x] 首次运行自动下载视觉投影器 (visual.mnn.weight)
- [x] 下载进度条实时显示，支持断点续传
- [x] 文本对话（流式输出）
- [x] 图片上传（多图支持）
- [x] 图片 + 文字多模态理解
- [x] 对话历史管理（Markdown渲染）
- [x] 模型加载状态显示
- [x] 取消生成

### 模型信息
- 主模型: `llm.mnn.weight` (~8GB, MNN Qwen3.5-4B格式)
- 视觉投影器: `visual.mnn.weight` (~400MB)
- 来源: https://modelscope.cn/models/MNN/Qwen3.5-4B-MNN

## 4. 目录结构
```
xueba-emperor-mnn/
├── backend/
│   ├── server.py          # FastAPI服务
│   ├── mnn_engine.py       # MNN LLM引擎封装
│   ├── downloader.py       # 模型下载器（断点续传）
│   ├── config.json         # MNN模型配置
│   └── models/             # 模型文件目录
├── frontend/
│   ├── package.json
│   ├── main.js             # Electron主进程
│   ├── preload.js          # 预加载脚本
│   ├── index.html          # 主页
│   ├── renderer.js         # 渲染进程
│   └── assets/             # 静态资源
├── build/                  # 构建脚本
│   ├── build_backend.bat
│   └── build_electron.bat
└── SPEC.md
```

## 5. UI设计
- **配色**: 深色主题 (#0d1117 背景, #58a6ff 高亮)
- **布局**: 左侧设置栏 + 右侧聊天区
- **字体**: "Microsoft YaHei", sans-serif
- **风格**: GitHub Copilot风格，简洁专业

## 6. API设计
- POST /api/chat          - 发送消息，支持图片base64
- GET  /api/status         - 获取模型加载状态
- POST /api/cancel         - 取消当前生成
- GET  /api/model-info     - 获取模型信息
- GET  /api/download-status - 下载进度

## 7. 验收标准
- [ ] 首次运行自动弹出下载窗口
- [ ] 下载过程有进度条显示
- [ ] 下载完成后自动加载模型
- [ ] 文本对话正常响应
- [ ] 上传图片后模型能识别图片内容
- [ ] 流式输出文字逐字显示
- [ ] 生成可独立运行的 exe 文件
