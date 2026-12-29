"""Finds Ollama and starts it when needed, so the learner never has to."""

import asyncio
import os
import shutil
import subprocess
import sys
from pathlib import Path

from .tied import tie


def find_ollama(models: Path) -> Path | None:
    """Our own copy first, then one the learner already has."""
    installed = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs/Ollama/ollama.exe"
    on_path = shutil.which("ollama")
    places = [models / "ollama/ollama.exe", installed, *([Path(on_path)] if on_path else [])]
    return next((p for p in places if p.is_file()), None)


class OllamaProcess:
    """A private Ollama on its own port. It never touches one that is already running."""

    def __init__(self, exe: Path, models: Path, port: int = 11435):
        self.exe, self.models, self.port = exe, models, port
        self.url = f"http://127.0.0.1:{port}"
        self._process: subprocess.Popen | None = None
        self._tie: object | None = None

    def environment(self) -> dict[str, str]:
        return {
            **os.environ,
            "OLLAMA_HOST": f"127.0.0.1:{self.port}",
            "OLLAMA_MODELS": str(self.models / "ollama-models"),
            "OLLAMA_NO_CLOUD": "1",  # nothing may leave the computer
            "OLLAMA_NOHISTORY": "1",
            "OLLAMA_NUM_PARALLEL": "1",
        }

    async def start(self, ready, wait_s: float = 30) -> bool:
        """ready() is an async check that the server answers."""
        if await ready():
            return True
        flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
        self._process = subprocess.Popen(
            [self.exe, "serve"],
            env=self.environment(),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=flags,
        )
        self._tie = tie(self._process)
        for _ in range(int(wait_s * 4)):
            if self._process.poll() is not None:
                return False
            if await ready():
                return True
            await asyncio.sleep(0.25)
        return False

    def stop(self) -> None:
        """Stops only the copy this app started."""
        if self._process and self._process.poll() is None:
            if sys.platform == "win32":  # Ollama runs the model in a child process
                subprocess.run(["taskkill", "/PID", str(self._process.pid), "/T", "/F"], capture_output=True)
            else:
                self._process.terminate()
            self._process.wait(timeout=10)
        self._process = None
