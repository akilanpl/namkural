import hashlib
import json
import os
from pathlib import Path
from threading import Lock

MAX_FILES = 500
MAX_BYTES = 100 * 1024 * 1024


class TtsCache:
    def __init__(self, directory: Path):
        self.directory = directory
        self._lock = Lock()

    def path(self, text, language, model, speaker, pace) -> Path:
        key = json.dumps([text, language, model, speaker, pace], ensure_ascii=False)
        return self.directory / (hashlib.sha256(key.encode()).hexdigest() + ".wav")

    def read(self, path: Path) -> bytes | None:
        with self._lock:
            try:
                return path.read_bytes()
            except FileNotFoundError:
                return None

    def write(self, path: Path, audio: bytes):
        with self._lock:
            self.directory.mkdir(parents=True, exist_ok=True)
            pending = path.with_suffix(".part")
            try:
                pending.write_bytes(audio)
                os.replace(pending, path)
            finally:
                pending.unlink(missing_ok=True)
            entries = [(entry.stat(), entry) for entry in self.directory.glob("*.wav")]
            entries.sort(key=lambda item: (item[0].st_mtime_ns, item[1]))
            total = sum(stat.st_size for stat, _ in entries)
            count = len(entries)
            for stat, entry in entries:
                if count <= MAX_FILES and total <= MAX_BYTES:
                    break
                entry.unlink(missing_ok=True)
                count -= 1
                total -= stat.st_size
