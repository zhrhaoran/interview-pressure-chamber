from __future__ import annotations

import asyncio
import io
import subprocess
import threading
import wave
from pathlib import Path

import numpy as np

from .config import Settings
from .errors import ApiProblem
from .schemas import EngineStatus


class SpeechService:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._asr = None
        self._tts = None
        self._asr_error = "模型尚未加载"
        self._tts_error = "模型尚未加载"
        self._lock = threading.Lock()

    async def load(self) -> None:
        await asyncio.to_thread(self._load_asr)
        await asyncio.to_thread(self._load_tts)

    def asr_status(self) -> EngineStatus:
        return EngineStatus(
            ready=self._asr is not None,
            detail="SenseVoiceSmall 已加载" if self._asr is not None else self._asr_error,
        )

    def tts_status(self) -> EngineStatus:
        return EngineStatus(
            ready=self._tts is not None,
            detail="Kokoro v1.1-zh 已加载" if self._tts is not None else self._tts_error,
        )

    async def transcribe(self, audio: bytes) -> str:
        if self._asr is None:
            raise ApiProblem(
                503,
                "E_VOICE_MODEL_UNAVAILABLE",
                f"语音识别模型不可用：{self._asr_error}",
                True,
            )
        try:
            samples = await asyncio.to_thread(self._decode_audio, audio)
            text = await asyncio.to_thread(self._recognize, samples)
        except ApiProblem:
            raise
        except Exception as exc:
            raise ApiProblem(
                502,
                "E_ASR_FAIL",
                "语音识别失败，请重试或改用文字",
                True,
            ) from exc
        if not text.strip():
            raise ApiProblem(422, "E_ASR_FAIL", "没有识别到有效语音", True)
        return text.strip()

    async def synthesize(self, text: str) -> bytes:
        if self._tts is None:
            raise ApiProblem(
                503,
                "E_VOICE_MODEL_UNAVAILABLE",
                f"语音合成模型不可用：{self._tts_error}",
                True,
            )
        cleaned = " ".join(text.split())
        if not cleaned:
            raise ApiProblem(400, "E_TTS_FAIL", "没有可合成的文本")
        try:
            return await asyncio.to_thread(self._generate_wav, cleaned)
        except Exception as exc:
            raise ApiProblem(
                502,
                "E_TTS_FAIL",
                "语音合成失败，请重试",
                True,
            ) from exc

    def _load_asr(self) -> None:
        model = self._find_file(
            self.settings.asr_model_dir,
            ("model.int8.onnx", "model.onnx"),
        )
        tokens = self.settings.asr_model_dir / "tokens.txt"
        if model is None or not tokens.is_file():
            self._asr_error = (
                "缺少 SenseVoice 模型，请先运行 "
                "server/scripts/download_models.py"
            )
            return
        try:
            import sherpa_onnx

            self._asr = sherpa_onnx.OfflineRecognizer.from_sense_voice(
                model=str(model),
                tokens=str(tokens),
                num_threads=self.settings.num_threads,
                use_itn=True,
                language="auto",
                debug=False,
            )
            self._asr_error = ""
        except Exception as exc:
            self._asr_error = f"SenseVoice 加载失败：{exc}"

    def _load_tts(self) -> None:
        root = self.settings.tts_model_dir
        model = self._find_file(root, ("model.int8.onnx", "model.onnx"))
        required = {
            "voices": root / "voices.bin",
            "tokens": root / "tokens.txt",
            "data_dir": root / "espeak-ng-data",
            "lexicon-zh": root / "lexicon-zh.txt",
        }
        missing = [name for name, path in required.items() if not path.exists()]
        if model is None or missing:
            self._tts_error = (
                "缺少 Kokoro 模型文件，请先运行 "
                "server/scripts/download_models.py"
            )
            return
        try:
            import sherpa_onnx

            lexicon_files = [
                root / "lexicon-us-en.txt",
                root / "lexicon-zh.txt",
            ]
            lexicon = ",".join(
                str(path) for path in lexicon_files if path.is_file()
            )
            rule_fsts = ",".join(
                str(path)
                for path in (
                    root / "date-zh.fst",
                    root / "phone-zh.fst",
                    root / "number-zh.fst",
                )
                if path.is_file()
            )
            config = sherpa_onnx.OfflineTtsConfig(
                model=sherpa_onnx.OfflineTtsModelConfig(
                    kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
                        model=str(model),
                        voices=str(required["voices"]),
                        tokens=str(required["tokens"]),
                        data_dir=str(required["data_dir"]),
                        lexicon=lexicon,
                    ),
                    num_threads=self.settings.num_threads,
                    debug=False,
                ),
                rule_fsts=rule_fsts,
                max_num_sentences=1,
            )
            if not config.validate():
                raise RuntimeError("Kokoro 配置校验失败")
            self._tts = sherpa_onnx.OfflineTts(config)
            self._tts_error = ""
        except Exception as exc:
            self._tts_error = f"Kokoro 加载失败：{exc}"

    def _decode_audio(self, audio: bytes) -> np.ndarray:
        try:
            completed = subprocess.run(
                [
                    self.settings.ffmpeg_bin,
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    "pipe:0",
                    "-f",
                    "f32le",
                    "-ac",
                    "1",
                    "-ar",
                    "16000",
                    "pipe:1",
                ],
                input=audio,
                capture_output=True,
                timeout=30,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise ApiProblem(
                500,
                "E_VOICE_BACKEND",
                "音频转换失败，请确认后端已安装 ffmpeg",
            ) from exc
        if completed.returncode != 0:
            raise ApiProblem(422, "E_ASR_FAIL", "音频格式无法转换")
        samples = np.frombuffer(completed.stdout, dtype=np.float32)
        if samples.size == 0:
            raise ApiProblem(422, "E_ASR_FAIL", "录音内容为空")
        return samples

    def _recognize(self, samples: np.ndarray) -> str:
        with self._lock:
            stream = self._asr.create_stream()
            stream.accept_waveform(16000, samples)
            self._asr.decode_stream(stream)
            return stream.result.text

    def _generate_wav(self, text: str) -> bytes:
        with self._lock:
            audio = self._tts.generate(
                text=text,
                sid=self.settings.tts_sid,
                speed=self.settings.tts_speed,
            )
        samples = np.asarray(audio.samples, dtype=np.float32)
        pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2")
        output = io.BytesIO()
        with wave.open(output, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(audio.sample_rate)
            wav.writeframes(pcm.tobytes())
        return output.getvalue()

    @staticmethod
    def _find_file(directory: Path, names: tuple[str, ...]) -> Path | None:
        for name in names:
            path = directory / name
            if path.is_file():
                return path
        return None
