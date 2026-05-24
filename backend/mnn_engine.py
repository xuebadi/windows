"""
MNN LLM 引擎封装 - Qwen3.5-4B-MNN
"""
import os
import sys
import time
import base64
import io
import json
import traceback
import threading
from typing import Optional, Generator, List, Dict, Any

# Add MNN to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

# Try to import MNN LLM
try:
    from MNN import llm as mnn_llm
    from MNN import cv as mnn_cv
    MNN_AVAILABLE = True
except ImportError as e:
    MNN_AVAILABLE = False
    print(f"[MNN Engine] MNN import failed: {e}")


class MNNEngine:
    """Qwen3.5-4B-MNN 推理引擎封装"""

    def __init__(self, models_dir: str):
        self.models_dir = models_dir
        self.llm_path = os.path.join(models_dir, "llm.mnn.weight")
        self.visual_path = os.path.join(models_dir, "visual.mnn.weight")
        self.config_path = os.path.join(models_dir, "config.json")
        self._llm: Optional[Any] = None
        self._status = "idle"  # idle, loading, ready, error
        self._status_message = ""
        self._loading_progress = 0
        self._generation_thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()

    @property
    def status(self) -> str:
        return self._status

    @property
    def status_message(self) -> str:
        return self._status_message

    @property
    def loading_progress(self) -> float:
        return self._loading_progress

    def is_ready(self) -> bool:
        return self._status == "ready" and self._llm is not None

    def _create_config(self):
        """创建 MNN config.json"""
        config = {
            "model_path": self.models_dir,
            "llm": {
                "mnn_path": "llm.mnn.weight",
                "visual_path": "visual.mnn.weight",
                "torch_mnn": True,
                "num_threads": 4,
                "kv_cache": {
                    "type": "MMAP",
                    "max_length": 4096
                }
            }
        }

        with open(self.config_path, "w", encoding="utf-8") as f:
            json.dump(config, f, indent=2)

        print(f"[MNN Engine] Created config at {self.config_path}")
        return self.config_path

    def load(self) -> bool:
        """加载模型"""
        if not MNN_AVAILABLE:
            self._status = "error"
            self._status_message = "MNN库未安装，请运行: pip install mnn"
            return False

        if not os.path.exists(self.llm_path):
            self._status = "error"
            self._status_message = f"主模型文件不存在: {self.llm_path}"
            return False

        if not os.path.exists(self.visual_path):
            self._status = "error"
            self._status_message = f"视觉投影器文件不存在: {self.visual_path}"
            return False

        self._status = "loading"
        self._status_message = "正在加载模型..."
        self._loading_progress = 0

        try:
            # Create config.json
            config_path = self._create_config()
            self._loading_progress = 10

            print(f"[MNN Engine] Loading model from {config_path}...")

            # Create LLM instance
            self._llm = mnn_llm.create(config_path)
            self._loading_progress = 30

            # Load model
            self._llm.load()
            self._loading_progress = 90

            # Set config for CPU backend
            self._llm.set_config({"backend_type": "CPU", "num_thread": 4})
            self._loading_progress = 100

            self._status = "ready"
            self._status_message = "模型加载完成"
            print(f"[MNN Engine] Model loaded successfully!")
            return True

        except Exception as e:
            self._status = "error"
            self._status_message = f"模型加载失败: {str(e)}\n{traceback.format_exc()}"
            print(f"[MNN Engine] Load error: {self._status_message}")
            return False

    def _load_image_from_base64(self, img_data: str) -> Any:
        """从base64加载图片"""
        try:
            img_bytes = base64.b64decode(img_data)
            img_buffer = io.BytesIO(img_bytes)

            # Read image using MNN CV or PIL
            try:
                from PIL import Image
                pil_img = Image.open(img_buffer).convert("RGB")
                return pil_img
            except ImportError:
                # Fallback: just pass bytes
                return img_bytes

        except Exception as e:
            print(f"[MNN Engine] Image load error: {e}")
            return None

    def chat(self, prompt: str, images: List[str] = None, stream: bool = True) -> str:
        """
        发送对话请求
        images: base64编码的图片列表
        """
        if not self.is_ready():
            return f"[错误] 模型未就绪: {self._status_message}"

        try:
            # Prepare prompt with images
            if images:
                image_inputs = []
                for i, img_b64 in enumerate(images):
                    img = self._load_image_from_base64(img_b64)
                    if img is not None:
                        if hasattr(img, 'size'):
                            w, h = img.size
                        else:
                            w, h = 224, 224
                        image_inputs.append({"data": img, "width": w, "height": h})

                prompt_data = {
                    "text": prompt,
                    "images": image_inputs
                }
            else:
                prompt_data = prompt

            if stream:
                return self._stream_chat(prompt_data)
            else:
                # Non-streaming
                result = self._llm.response(prompt_data, stream=False)
                return result if result else "[无响应]"

        except Exception as e:
            print(f"[MNN Engine] Chat error: {e}")
            traceback.print_exc()
            return f"[错误] {str(e)}"

    def _stream_chat(self, prompt_data) -> str:
        """流式对话"""
        self._stop_event.clear()
        result_chunks = []

        try:
            result = self._llm.response(prompt_data, stream=True)
            if isinstance(result, str):
                return result

            # Generator-based streaming
            for chunk in result:
                if self._stop_event.is_set():
                    print("[MNN Engine] Generation stopped by user")
                    break
                if chunk:
                    result_chunks.append(str(chunk))

            return "".join(result_chunks)

        except Exception as e:
            print(f"[MNN Engine] Stream error: {e}")
            traceback.print_exc()
            return f"[错误] {str(e)}"

    def stop(self):
        """停止生成"""
        self._stop_event.set()
        if self._llm:
            try:
                # Try to reset/stop the model
                self._llm.reset()
            except:
                pass
        print("[MNN Engine] Stop requested")

    def unload(self):
        """卸载模型"""
        self._llm = None
        self._status = "idle"
        self._status_message = ""
        self._loading_progress = 0
        print("[MNN Engine] Model unloaded")

    def get_info(self) -> dict:
        """获取模型信息"""
        return {
            "model_type": "Qwen3.5-4B-MNN",
            "status": self._status,
            "status_message": self._status_message,
            "loading_progress": self._loading_progress,
            "is_ready": self.is_ready(),
            "models_dir": self.models_dir,
            "llm_exists": os.path.exists(self.llm_path),
            "visual_exists": os.path.exists(self.visual_path),
        }


def format_size(size_bytes: int) -> str:
    """格式化文件大小"""
    if size_bytes < 1024:
        return f"{size_bytes}B"
    elif size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f}KB"
    elif size_bytes < 1024 * 1024 * 1024:
        return f"{size_bytes / (1024 * 1024):.1f}MB"
    else:
        return f"{size_bytes / (1024 * 1024 * 1024):.2f}GB"
