import asyncio
import subprocess
import sys
import time
from pathlib import Path

import pytest

from app.engines import factory
from app.engines.base import EngineError
from app.engines.ollama_process import OllamaProcess, find_ollama


@pytest.fixture
def no_ollama(monkeypatch, tmp_path):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "none"))
    monkeypatch.setattr("shutil.which", lambda _: None)


def test_our_own_copy_wins(no_ollama, tmp_path):
    assert find_ollama(tmp_path) is None
    (tmp_path / "ollama").mkdir()
    (tmp_path / "ollama/ollama.exe").touch()
    assert find_ollama(tmp_path) == tmp_path / "ollama/ollama.exe"


def test_private_ollama_has_no_cloud_and_is_local_only(tmp_path):
    env = OllamaProcess(tmp_path / "x.exe", tmp_path).environment()
    assert env["OLLAMA_NO_CLOUD"] == "1"
    assert env["OLLAMA_HOST"].startswith("127.0.0.1:")


def test_missing_models_are_reported_one_by_one(no_ollama, tmp_path):
    async def run():
        engines = factory.Engines(tmp_path)
        for engine in (engines.recogniser, engines.pronouncer, engines.speaker):
            with pytest.raises(EngineError) as error:
                await engine()
            assert error.value.code == "model_missing"
        engines.llm.status = lambda: asyncio.sleep(0, "llm_not_running")
        assert await engines.start_llm() == "llm_missing"
        await engines.close()

    asyncio.run(run())


def test_a_running_ollama_is_left_alone(tmp_path):
    async def run():
        process = OllamaProcess(tmp_path / "does-not-exist.exe", tmp_path)
        assert await process.start(lambda: asyncio.sleep(0, True))
        process.stop()

    asyncio.run(run())


@pytest.mark.skipif(sys.platform != "win32", reason="Windows only")
def test_what_we_start_ends_even_if_we_are_killed(tmp_path):
    ours = """
import subprocess, sys, time
from app.engines.tied import tie
child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
keep = tie(child)
print(child.pid if keep else 0, flush=True)
time.sleep(60)
"""
    parent = subprocess.Popen([sys.executable, "-c", ours], stdout=subprocess.PIPE, text=True, cwd=Path(__file__).parents[1])
    child = int(parent.stdout.readline())
    assert child
    parent.kill()
    parent.wait()
    for _ in range(50):
        listed = subprocess.run(["tasklist", "/FI", f"PID eq {child}"], capture_output=True, text=True).stdout
        if str(child) not in listed:
            return
        time.sleep(0.1)
    pytest.fail("the child is still running")
