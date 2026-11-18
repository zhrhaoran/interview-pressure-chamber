from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import shutil
import sys
import threading
import urllib.parse
import urllib.request
from pathlib import Path, PurePosixPath

SERVER_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODEL_ROOT = SERVER_ROOT / "models"
MIRRORS = (
    os.getenv("VOICE_MODEL_MIRROR", "https://hf-mirror.com").rstrip("/"),
    "https://huggingface.co",
)
MODELS = {
    "asr": {
        "repo": "csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09",
        "directory": "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09",
        "include": {"model.int8.onnx", "tokens.txt", "README.md"},
        "prefixes": (),
        "required": ("model.int8.onnx", "tokens.txt"),
    },
    "tts": {
        "repo": "csukuangfj/kokoro-int8-multi-lang-v1_1",
        "directory": "kokoro-int8-multi-lang-v1_1",
        "include": {
            "model.int8.onnx",
            "tokens.txt",
            "voices.bin",
            "lexicon-us-en.txt",
            "lexicon-zh.txt",
            "number-zh.fst",
            "phone-zh.fst",
            "date-zh.fst",
            "README.md",
            "LICENSE",
        },
        "prefixes": ("espeak-ng-data/",),
        "required": (
            "model.int8.onnx",
            "tokens.txt",
            "voices.bin",
            "lexicon-zh.txt",
            "espeak-ng-data/phondata",
        ),
        "priority": (
            "model.int8.onnx",
            "voices.bin",
            "tokens.txt",
            "lexicon-zh.txt",
            "lexicon-us-en.txt",
        ),
    },
}


def api_json(url: str) -> dict:
    request = urllib.request.Request(url, headers={"User-Agent": "voice-backend/0.1"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def model_files(repo: str) -> list[str]:
    last_error: Exception | None = None
    for mirror in MIRRORS:
        try:
            data = api_json(f"{mirror}/api/models/{repo}")
            return [item["rfilename"] for item in data["siblings"]]
        except Exception as exc:
            last_error = exc
    raise RuntimeError(f"无法读取模型仓库 {repo}: {last_error}")


def remote_size(url: str) -> int:
    request = urllib.request.Request(
        url,
        method="HEAD",
        headers={"User-Agent": "voice-backend/0.1"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return int(response.headers.get("Content-Length", "0"))


def download_parallel(
    url: str,
    filename: str,
    target: Path,
    size: int,
    jobs: int = 8,
) -> None:
    chunk_size = (size + jobs - 1) // jobs
    chunks = [
        (
            index,
            index * chunk_size,
            min(size - 1, (index + 1) * chunk_size - 1),
        )
        for index in range(jobs)
        if index * chunk_size < size
    ]
    lock = threading.Lock()
    completed = 0
    next_report = 20 * 1024 * 1024

    def fetch(index: int, start: int, end: int) -> Path:
        nonlocal completed, next_report
        part = target.parent / f"{target.name}.part.{index}"
        for attempt in range(3):
            try:
                request = urllib.request.Request(
                    url,
                    headers={
                        "User-Agent": "voice-backend/0.1",
                        "Range": f"bytes={start}-{end}",
                    },
                )
                with urllib.request.urlopen(request, timeout=120) as response:
                    if response.status != 206:
                        raise RuntimeError("模型源不支持分块下载")
                    expected = end - start + 1
                    received = 0
                    with part.open("wb") as out:
                        while chunk := response.read(1024 * 1024):
                            out.write(chunk)
                            received += len(chunk)
                            with lock:
                                completed += len(chunk)
                                if completed >= next_report:
                                    print(
                                        f"  {completed // 1024 // 1024} MB"
                                        f" / {size // 1024 // 1024} MB"
                                    )
                                    next_report += 20 * 1024 * 1024
                if received != expected:
                    raise RuntimeError(
                        f"分块 {index} 长度错误: {received}/{expected}"
                    )
                return part
            except Exception:
                part.unlink(missing_ok=True)
                if attempt == 2:
                    raise
        raise RuntimeError("分块下载失败")

    print(f"下载 {filename}（{size // 1024 // 1024} MB，{jobs} 路）")
    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=jobs) as pool:
            parts = list(pool.map(lambda item: fetch(*item), chunks))
        with target.open("wb") as out:
            for part in parts:
                with part.open("rb") as source:
                    shutil.copyfileobj(source, out)
        if target.stat().st_size != size:
            raise RuntimeError("合并后的模型大小不匹配")
    finally:
        for index, _, _ in chunks:
            (target.parent / f"{target.name}.part.{index}").unlink(missing_ok=True)


def download_file(repo: str, filename: str, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.is_file() and target.stat().st_size > 0:
        print(f"已存在 {filename}")
        return
    encoded = urllib.parse.quote(filename, safe="/")
    last_error: Exception | None = None
    for mirror in MIRRORS:
        url = f"{mirror}/{repo}/resolve/main/{encoded}"
        part = target.parent / f"{target.name}.part"
        try:
            size = remote_size(url)
            if size >= 8 * 1024 * 1024:
                download_parallel(url, filename, target, size)
            else:
                request = urllib.request.Request(
                    url,
                    headers={"User-Agent": "voice-backend/0.1"},
                )
                print(f"下载 {filename}")
                with urllib.request.urlopen(request, timeout=120) as response, part.open("wb") as out:
                    while chunk := response.read(1024 * 1024):
                        out.write(chunk)
                part.replace(target)
            return
        except Exception as exc:
            part.unlink(missing_ok=True)
            last_error = exc
    raise RuntimeError(f"下载 {filename} 失败: {last_error}")


def install_model(name: str, model_root: Path) -> None:
    spec = MODELS[name]
    repo = spec["repo"]
    files = model_files(repo)
    selected = [
        filename
        for filename in files
        if filename in spec["include"] or filename.startswith(spec["prefixes"])
    ]
    priority = {
        filename: index
        for index, filename in enumerate(spec.get("priority", ()))
    }
    selected.sort(key=lambda filename: (priority.get(filename, 1000), filename))
    directory = model_root / spec["directory"]
    for filename in selected:
        relative = PurePosixPath(filename)
        download_file(repo, filename, directory.joinpath(*relative.parts))
    missing = [
        filename
        for filename in spec["required"]
        if not (directory / filename).is_file()
    ]
    if missing:
        raise RuntimeError(f"{name} 模型文件不完整: {', '.join(missing)}")


def main() -> int:
    parser = argparse.ArgumentParser(description="下载 SenseVoice 与 Kokoro 模型")
    parser.add_argument(
        "--only",
        action="append",
        choices=("asr", "tts"),
        default=[],
        help="只安装指定模型，可重复；默认安装 ASR 和 TTS",
    )
    parser.add_argument("--model-root", type=Path, default=DEFAULT_MODEL_ROOT)
    args = parser.parse_args()
    args.model_root.mkdir(parents=True, exist_ok=True)
    for name in args.only or ("asr", "tts"):
        print(f"安装 {name} 模型")
        install_model(name, args.model_root)
    print(f"模型已安装到 {args.model_root}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
