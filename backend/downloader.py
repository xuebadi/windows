"""
模型下载器 - 支持断点续传、进度回调
"""
import os
import math
import threading
import urllib.request
import urllib.error

class ModelDownloader:
    """下载主模型和视觉投影器，支持断点续传"""

    LLM_MODEL_URL = "https://modelscope.cn/models/MNN/Qwen3.5-4B-MNN/resolve/master/llm.mnn.weight"
    VISUAL_MODEL_URL = "https://modelscope.cn/models/MNN/Qwen3.5-4B-MNN/resolve/master/visual.mnn.weight"

    def __init__(self, models_dir: str):
        self.models_dir = models_dir
        self.llm_path = os.path.join(models_dir, "llm.mnn.weight")
        self.visual_path = os.path.join(models_dir, "visual.mnn.weight")
        self._cancel = threading.Event()
        self._progress_callback = None

    def set_progress_callback(self, callback):
        """设置进度回调: callback(filename, downloaded_bytes, total_bytes, speed_bps)"""
        self._progress_callback = callback

    def cancel(self):
        self._cancel.set()

    def _get_downloaded_size(self, path: str) -> int:
        if os.path.exists(path):
            return os.path.getsize(path)
        return 0

    def _download_file(self, url: str, dest_path: str, filename: str, headers: dict = None) -> bool:
        """下载单个文件，带断点续传"""
        self._cancel.clear()

        # Check existing file
        existing_size = self._get_downloaded_size(dest_path)

        req = urllib.request.Request(url)
        req.add_header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        if existing_size > 0:
            req.add_header("Range", f"bytes={existing_size}-")

        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                total_size = existing_size
                content_range = response.headers.get("Content-Range", "")
                if content_range and "/" in content_range:
                    total_size_str = content_range.split("/")[-1]
                    if total_size_str.isdigit():
                        total_size = int(total_size_str)

                mode = "ab" if existing_size > 0 else "wb"
                downloaded = existing_size
                chunk_size = 1024 * 1024  # 1MB

                with open(dest_path, mode) as f:
                    while True:
                        if self._cancel.is_set():
                            print(f"[Download] Cancelled: {filename}")
                            return False

                        chunk = response.read(chunk_size)
                        if not chunk:
                            break

                        f.write(chunk)
                        downloaded += len(chunk)

                        speed = 0
                        if self._progress_callback:
                            self._progress_callback(filename, downloaded, total_size, speed)

                print(f"[Download] Complete: {filename} ({downloaded} bytes)")
                return True

        except urllib.error.HTTPError as e:
            if e.code == 416:  # Range Not Satisfiable - file already complete
                print(f"[Download] File already complete: {filename}")
                return True
            print(f"[Download] HTTP Error {e.code}: {filename}")
            return False
        except Exception as e:
            print(f"[Download] Error: {e}")
            return False

    def download_all(self, llm_progress_callback=None, visual_progress_callback=None) -> dict:
        """
        下载所有模型文件
        返回: {"llm": True/False, "visual": True/False}
        """
        results = {}

        # Download LLM model
        def llm_cb(downloaded, total, speed):
            if llm_progress_callback:
                pct = (downloaded / total * 100) if total > 0 else 0
                llm_progress_callback(downloaded, total, pct)
            if self._progress_callback:
                self._progress_callback("llm.mnn.weight", downloaded, total, speed)

        print(f"[Downloader] Starting LLM model download...")
        results["llm"] = self._download_file_with_progress(self.LLM_MODEL_URL, self.llm_path, "llm.mnn.weight", llm_cb)

        if not results["llm"]:
            return results

        # Download Visual projector
        def visual_cb(downloaded, total, pct):
            if visual_progress_callback:
                visual_progress_callback(downloaded, total, pct)
            if self._progress_callback:
                self._progress_callback("visual.mnn.weight", downloaded, total, speed)

        print(f"[Downloader] Starting Visual projector download...")
        results["visual"] = self._download_file_with_progress(self.VISUAL_MODEL_URL, self.visual_path, "visual.mnn.weight", visual_cb)

        return results

    def _download_file_with_progress(self, url: str, dest_path: str, filename: str, progress_callback) -> bool:
        """带进度回调的下载"""
        self._cancel.clear()

        existing_size = self._get_downloaded_size(dest_path)

        # Get file size first
        req = urllib.request.Request(url)
        req.add_header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                total_size = int(resp.headers.get("Content-Length", 0))
        except:
            total_size = 0

        # Resume if needed
        mode = "ab" if existing_size > 0 else "wb"
        downloaded = existing_size

        req2 = urllib.request.Request(url)
        req2.add_header("User-Agent", "Mozilla/5.0")
        if existing_size > 0:
            req2.add_header("Range", f"bytes={existing_size}-")

        try:
            with urllib.request.urlopen(req2, timeout=60) as response:
                with open(dest_path, mode) as f:
                    last_time = threading.current_thread().start_time if hasattr(threading.current_thread(), 'start_time') else None
                    import time
                    last_time = time.time()
                    last_downloaded = downloaded

                    while True:
                        if self._cancel.is_set():
                            return False

                        chunk = response.read(1024 * 512)  # 512KB chunks
                        if not chunk:
                            break

                        f.write(chunk)
                        downloaded += len(chunk)

                        now = time.time()
                        elapsed = now - last_time
                        speed = 0
                        if elapsed >= 0.5:
                            speed = (downloaded - last_downloaded) / elapsed
                            last_time = now
                            last_downloaded = downloaded

                        if progress_callback:
                            pct = (downloaded / total_size * 100) if total_size > 0 else 0
                            progress_callback(downloaded, total_size, pct, speed)

            return True
        except urllib.error.HTTPError as e:
            if e.code == 416:
                return True  # Already complete
            print(f"HTTP Error {e.code}: {e.reason}")
            return False
        except Exception as e:
            print(f"Download error: {e}")
            return False

    def check_models_exist(self) -> bool:
        """检查模型文件是否已存在"""
        return os.path.exists(self.llm_path) and os.path.exists(self.visual_path)

    def get_model_sizes(self) -> dict:
        """获取已下载文件大小"""
        return {
            "llm": os.path.getsize(self.llm_path) if os.path.exists(self.llm_path) else 0,
            "visual": os.path.getsize(self.visual_path) if os.path.exists(self.visual_path) else 0,
        }
