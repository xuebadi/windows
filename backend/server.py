"""
学霸帝AI - FastAPI 后端服务
Qwen3.5-4B-MNN 多模态助手
"""
import os
import sys
import json
import asyncio
import threading
import tempfile
import base64
from pathlib import Path
from typing import Optional, List
from datetime import datetime

# FastAPI
try:
    from fastapi import FastAPI, HTTPException
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import StreamingResponse, JSONResponse
    from pydantic import BaseModel
    FASTAPI_AVAILABLE = True
except ImportError:
    FASTAPI_AVAILABLE = False
    print("FastAPI not available, installing...")
    os.system(f"{sys.executable} -m pip install fastapi uvicorn python-multipart aiofiles")

# Get base directory
BASE_DIR = Path(__file__).parent.resolve()
MODELS_DIR = BASE_DIR / "models"
MODELS_DIR.mkdir(exist_ok=True)

# Import our modules
sys.path.insert(0, str(BASE_DIR))
from mnn_engine import MNNEngine
from downloader import ModelDownloader

# Initialize components
engine = MNNEngine(str(MODELS_DIR))
downloader = ModelDownloader(str(MODELS_DIR))

# Download tracking
download_status = {
    "llm": {"downloaded": 0, "total": 0, "progress": 0, "done": False, "error": None},
    "visual": {"downloaded": 0, "total": 0, "progress": 0, "done": False, "error": None},
}
download_thread: Optional[threading.Thread] = None


def start_download():
    """Start model download in background thread"""
    global download_thread

    if download_thread and download_thread.is_alive():
        return

    def run():
        def llm_cb(downloaded, total, pct):
            download_status["llm"]["downloaded"] = downloaded
            download_status["llm"]["total"] = total
            download_status["llm"]["progress"] = pct

        def visual_cb(downloaded, total, pct):
            download_status["visual"]["downloaded"] = downloaded
            download_status["visual"]["total"] = total
            download_status["visual"]["progress"] = pct

        results = downloader.download_all(
            llm_progress_callback=llm_cb,
            visual_progress_callback=visual_cb
        )

        download_status["llm"]["done"] = results.get("llm", False)
        download_status["visual"]["done"] = results.get("visual", False)

        # Auto-load model when download complete
        if results.get("llm") and results.get("visual"):
            print("[Server] Download complete, loading model...")
            engine.load()

    download_thread = threading.Thread(target=run, daemon=True)
    download_thread.start()


# ============ FastAPI Setup ============
if FASTAPI_AVAILABLE:
    app = FastAPI(title="学霸帝AI - MNN Backend", version="1.0.0")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ============ Request Models ============
    class ChatRequest(BaseModel):
        message: str
        images: Optional[List[str]] = None  # base64 encoded images

    class CancelRequest(BaseModel):
        pass

    # ============ API Routes ============
    @app.get("/")
    async def root():
        return {"service": "学霸帝AI MNN Backend", "version": "1.0.0", "status": engine.status}

    @app.get("/api/status")
    async def get_status():
        """获取模型状态"""
        info = engine.get_info()
        return JSONResponse(content={
            **info,
            "download": download_status,
            "server_time": datetime.now().isoformat()
        })

    @app.get("/api/model-info")
    async def get_model_info():
        """获取模型信息"""
        return JSONResponse(content=engine.get_info())

    @app.get("/api/download-status")
    async def get_download_status():
        """获取下载进度"""
        return JSONResponse(content={
            "llm": download_status["llm"],
            "visual": download_status["visual"],
            "all_done": download_status["llm"]["done"] and download_status["visual"]["done"],
        })

    @app.post("/api/start-download")
    async def start_model_download():
        """开始下载模型"""
        if downloader.check_models_exist():
            return JSONResponse(content={"message": "模型已存在", "already_exists": True})

        start_download()
        return JSONResponse(content={"message": "下载已开始"})

    @app.post("/api/cancel-download")
    async def cancel_download():
        """取消下载"""
        downloader.cancel()
        return JSONResponse(content={"message": "下载已取消"})

    @app.post("/api/chat")
    async def chat(request: ChatRequest):
        """发送对话请求"""
        if not engine.is_ready():
            return JSONResponse(
                status_code=503,
                content={"error": f"模型未就绪，当前进度: {engine.status_message}"}
            )

        try:
            # Run in thread to avoid blocking
            loop = asyncio.get_event_loop()

            def do_chat():
                return engine.chat(request.message, images=request.images, stream=False)

            result = await loop.run_in_executor(None, do_chat)
            return JSONResponse(content={"response": result})

        except Exception as e:
            return JSONResponse(status_code=500, content={"error": str(e)})

    @app.post("/api/chat-stream")
    async def chat_stream(request: ChatRequest):
        """流式对话"""
        if not engine.is_ready():
            return JSONResponse(
                status_code=503,
                content={"error": f"模型未就绪: {engine.status_message}"}
            )

        async def event_generator():
            loop = asyncio.get_event_loop()

            def do_stream():
                result = engine.chat(request.message, images=request.images, stream=True)
                return result

            result = await loop.run_in_executor(None, do_stream)

            # Yield result as SSE
            yield f"data: {json.dumps({'type': 'content', 'content': result}, ensure_ascii=False)}\n\n"
            yield f"data: {json.dumps({'type': 'done'})}\n\n"

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            }
        )

    @app.post("/api/cancel")
    async def cancel_generation():
        """取消当前生成"""
        engine.stop()
        return JSONResponse(content={"message": "已发送停止信号"})

    @app.post("/api/load-model")
    async def load_model():
        """手动加载模型"""
        if engine.is_ready():
            return JSONResponse(content={"message": "模型已加载", "ready": True})

        success = await asyncio.get_event_loop().run_in_executor(None, engine.load)
        return JSONResponse(content={"message": "加载成功" if success else "加载失败", "ready": success})

    @app.post("/api/unload-model")
    async def unload_model():
        """卸载模型"""
        engine.unload()
        return JSONResponse(content={"message": "模型已卸载"})

    # ============ Startup ============
    @app.on_event("startup")
    async def startup():
        print("=" * 60)
        print("[XueBa Backend] MNN LLM Server starting...")
        print("=" * 60)
        print(f"Models directory: {MODELS_DIR}")

        # Check if models exist
        if downloader.check_models_exist():
            print("[OK] Model files found, loading...")
            # Load model in background
            def bg_load():
                engine.load()
            threading.Thread(target=bg_load, daemon=True).start()
        else:
            print("[WARN] Model files not found, first run needs download...")
            print(f"   LLM: {downloader.llm_path}")
            print(f"   Visual: {downloader.visual_path}")
        print("=" * 60)

    def run_server(host="127.0.0.1", port=8765):
        import uvicorn
        uvicorn.run(app, host=host, port=port, log_level="info")

else:
    print("FastAPI installation failed!")
    app = None

    def run_server(host="127.0.0.1", port=8765):
        print("Cannot start server - FastAPI not available")


if __name__ == "__main__":
    port = int(os.environ.get("XUEBA_PORT", "8765"))
    run_server(port=port)
