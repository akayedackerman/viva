"""A synthetic learner takes a real test on a running server. Usage: try_exam.py MODELS_DIR PORT MODE [SCENARIO]

Checks that everything works together and how long the learner waits. Not a measure of accuracy.
"""

import asyncio, json, sys, time
from pathlib import Path

import httpx
import websockets

sys.path.insert(0, str(Path(__file__).parents[1]))
from audio import pcm16k
from app.engines.speaker import Speaker

SAID = [
    "I think small shops are better because the seller know you, and you can ask him about the food. In supermarket nobody talk to you.",
    "Well, um, for example my grandmother goes to the same shop since twenty years, and the owner always gives her the fresh vegetables.",
    "Maybe in the future people will buy everything online, but I hope the markets don't disappear, because they are part of our culture.",
]


async def main(models, port, mode, scenario="chat"):
    speaker = Speaker(Path(models) / "kokoro")
    voices = [pcm16k(speaker.say(text, "us")) for text in SAID]
    del speaker
    async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}", trust_env=False) as http:
        while "loading" in (state := (await http.get("/api/status")).json())["engines"].values():
            await asyncio.sleep(1)
        print("engines", state["engines"])
        async with websockets.connect(f"ws://127.0.0.1:{port}/ws/exam", proxy=None, max_size=None) as ws:
            t = time.time()
            await ws.send(json.dumps({"type": "start", "mode": mode, "variety": "uk", "scenario": scenario}))
            sent = 0
            while True:
                m = json.loads(await ws.recv())
                if m["type"] == "step":
                    print(f"{time.time() - t:5.1f}s wait [{m['kind']}] {m['text']}  (voice: {bool(m['audio'])})", flush=True)
                    if sent == 4:
                        await ws.send('{"type": "finish"}')
                        t = time.time()
                        continue
                    pcm = voices[sent % len(voices)]
                    await ws.send('{"type": "answer_start"}')
                    for i in range(0, len(pcm), 6400):
                        await ws.send(pcm[i : i + 6400])
                        await asyncio.sleep(0.2)  # as fast as a person speaks
                    await ws.send('{"type": "answer_end"}')
                    sent, t = sent + 1, time.time()
                elif m["type"] == "scoring":
                    print(f"{time.time() - t:5.1f}s {m}", flush=True)
                elif m["type"] == "report":
                    r = m["report"]
                    print(f"{time.time() - t:5.1f}s report: overall {r['overall']}", {c: v["band"] for c, v in r["criteria"].items()}, "pronunciation", r["pronunciation"])
                    print(r["metrics"])
                    for x in r["marks"]:
                        print("  ", x["answer"], x["kind"], x["quote"], "->", x["better"])
                    break
                elif m["type"] == "error":
                    print("ERROR", m)
                    break
        print("history", (await http.get("/api/history")).json())


asyncio.run(main(*sys.argv[1:]))
