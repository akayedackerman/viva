<div align="center">

<img src="frontend/public/icon.svg" width="88" alt="Viva logo">

# Viva 开口

**Speak up. Your examiner lives on your own computer.**

Offline AI practice for spoken English and IELTS-style tests: speaking, pronunciation, listening,
reading, writing and interviews, in Chinese and English.

![Runs offline](https://img.shields.io/badge/AI-runs_offline-0C7560)
![Chinese and English](https://img.shields.io/badge/interface-中文_|_English-0C7560)
![Accents](https://img.shields.io/badge/voices-US_|_UK-0C7560)
![Python 3.13](https://img.shields.io/badge/Python-3.13-14323A)
![React 19](https://img.shields.io/badge/React-19-14323A)

English · [简体中文](README.zh-CN.md)

[Features](#features) · [Accuracy](#how-accurate-is-it) · [Privacy](#privacy) · [Run it](#run-it) · [How it works](#how-it-works)

<img src="docs/images/home-en.jpg" width="900" alt="The home page of Viva">

</div>

## Why Viva

| The problem | What Viva does |
| --- | --- |
| Many learners have nobody to practise speaking with | An examiner listens, asks follow-up questions and never gets tired |
| Most AI tutors need a paid account and send your voice to a server | Everything runs on your computer. Once it is set up, it needs no internet |
| A score alone does not tell you what to fix | Each comment points to your own words, with a better version and the reason |
| Many apps always show a score, even a made-up one | When Viva cannot score something, it says so |

## A quick look

| | |
| :---: | :---: |
| <img src="docs/images/room.jpg" alt="The exam room, with a question, the time left and the voice line"><br>**The exam room** | <img src="docs/images/report-top.jpg" alt="A speaking report with bands for fluency, vocabulary and grammar"><br>**Your report** |
| <img src="docs/images/pronunciation.jpg" alt="Ways to practise pronunciation"><br>**Pronunciation** | <img src="docs/images/paper.jpg" alt="A reading exercise written by the AI, in the exam layout"><br>**A reading test written by the AI** |
| <img src="docs/images/interviews.jpg" alt="Eight kinds of interview"><br>**Interviews** | <img src="docs/images/ranks.jpg" alt="Ranks, from Newcomer to Legend"><br>**Levels and ranks** |

*The learner in the report picture is a synthetic voice. The report is what the app gave it.*

## Features

### 🎙️ Speaking

- The full three-part test, or one part at a time, with four levels of difficulty.
- Part 2 has a cue card, a minute to prepare and a place for notes. In Part 3 up to two of the
  examiner's questions react to what you said.
- 12 original topic sets, or a new topic written by the AI.
- Free conversation: a job interview, a restaurant, a meeting or a chat.
- A report with bands for fluency, vocabulary and grammar, and pronunciation out of 10. Pauses, mistakes
  and strong phrases are marked on the line of your voice. Print it or save it as a PDF.
- If the connection drops or the computer sleeps, the examiner waits until you press Continue.

### 🗣️ Pronunciation

- **My weak sounds**: words and sentences chosen from the sounds you miss most
- **Words** and **sentences**: hear it, say it, see which sounds to fix
- **Hear the difference**: ship or sheep?
- **Say the difference**: say one of two similar words and see which one was understood
- **Word stress**, **tongue twisters** and **your own text**
- A chart of every sound, with how to make it and how well you say it

### 📚 Listening, reading and writing

- New exercises whenever you want. You choose the difficulty, the length and the time limit.
- The AI answers its own questions a second time without seeing the first answers. Questions that fail
  are thrown away. This usually takes about a minute, and the next exercise is prepared while you work.
- Gap filling, true / false / not given, multiple choice, matching and more.
- Essays, letters and reports, with a band, corrections and advice.
- Two original recordings that you can answer **by voice**: check what was heard before it counts.
- Your answers and the time left are saved. When you come back to a test, it stays paused at the exact
  second until you press play.

### 📝 Mock tests

- Listening, reading, writing and speaking, laid out like the computer-based exam: a clock, question
  numbers, review flags, highlighting, notes, text size and colours.
- Take a paper again exactly as it was, or with the questions mixed.
- **Viva ships no published test.** It reads papers that you have prepared from books you own, in a
  private folder on your computer. See [adding your own papers](docs/library.md). A paper that is
  missing says "Coming soon".

### 💼 Interviews and self-introductions

- Job, technical role, internship, university admission, scholarship, student visa, part-time and
  service jobs, and a tough panel. Type a role to get questions made for it.
- Self-introductions for a class or club, an interview, a university, a conference or a presentation, in
  30 seconds, one minute or two, with steps, useful phrases and an example.
- Every answer gets its own advice.

### 🏆 Progress that keeps you going

- **Notebook**: your mistakes and new words come back until you know them. Look a word up, or say a
  corrected sentence again.
- **Progress** for each skill, and every past result.
- **Levels 1 to 100** with 11 ranks, each with its own picture, frame, title and perk. Level 100 takes more
  than 400 days even at the daily limit.
- **41 achievements**, daily and weekly goals, streaks and shields.
- **Hard to cheat**: only the server gives points, and rushed, blank, guessed or repeated work earns none.
- **Buddy** suggests a break or cheers you on, never during a timed test or a recording.

### 👤 Guests and profiles

- Guests can open every page and try each test for one minute a day. After signing up they go on with
  the same answers.
- A profile has a username, an email and a password, a recovery code and a picture. It stays on this
  computer. You can download your data or delete it.

### 🔑 Your own AI (optional)

- Works with Gemini, OpenAI, Claude, DeepSeek, Qwen and OpenRouter. The service writes exercises,
  questions, explanations and advice.
- Marks always come from the built-in AI, so they stay comparable.
- The key is encrypted by Windows and never shown again. While this is on, the **text** of your
  answers goes to that service. Your voice never does.
- So far this was tested only with a stand-in, not with the real services.

<details>
<summary>See this page</summary>

![The page for your own AI service](docs/images/own-ai.jpg)

</details>

### ✨ Everywhere in the app

- Chinese and English on every page, and a switch between US and UK English for voices and spelling.
- Light and dark, lively animation, and sounds that you can turn off and that stay silent while you
  record. Animation is reduced if your system asks for it.
- Works with a keyboard and on narrow windows.

<img src="docs/images/phone.jpg" width="240" alt="The home page in a narrow window">

## How accurate is it?

Measured on one laptop. The full tables and limits are in [docs/accuracy.md](docs/accuracy.md).

| What | Result |
| --- | --- |
| Pronunciation of sentences read aloud, 125 speakers not used for tuning | correlation with expert scores **0.62** (1 = perfect) |
| Essays, 53 with a published band | **0.52** bands away on average; 77% within half a band |
| "Say the difference", speakers the app had never heard | right **95%** of the time; it says "can't tell" about 1 time in 10 |
| Speaking bands | **not measured**: we have no recordings with official scores |

Corrections can be wrong now and then. Every band is a practice estimate made by AI, not an official score.

## Privacy

- Your voice stays in memory and is dropped after marking.
- Results are kept in one folder on your computer. The app listens only on `127.0.0.1`.
- Nothing goes to the internet unless you switch on your own AI service.

## Run it

There is no installer yet, so this takes a few steps. Tested on Windows 11 with Python 3.13, Node 26, a
Ryzen 7 6800H and an RTX 3050 (4 GB). It has not been tested without a graphics card. Allow about 9 GB of disk space.

<details>
<summary><b>1. Get the models</b></summary>

Make a folder, for example `D:\viva-models`, with these files:

| File in the folder | From |
| --- | --- |
| `whisper-small.en\` `model.bin`, `config.json`, `tokenizer.json`, `vocabulary.txt` | [Systran/faster-whisper-small.en](https://huggingface.co/Systran/faster-whisper-small.en) |
| `phonemes\` `model_int8.onnx`, `config.json`, `vocab.json`, `preprocessor_config.json`, `tokenizer_config.json` | [wav2vec2-lv-60-espeak-cv-ft-ONNX](https://huggingface.co/onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX) (the model is in its `onnx` folder) |
| `kokoro\` `kokoro-v1.0.int8.onnx`, `voices-v1.0.bin` | [kokoro-onnx, model-files-v1.1](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) |

Install [Ollama](https://ollama.com/download). Viva runs it on its own port with its own model folder, so
fetch the language model the same way. In one PowerShell window:

```powershell
$env:OLLAMA_HOST = "127.0.0.1:11435"; $env:OLLAMA_MODELS = "D:\viva-models\ollama-models"; ollama serve
```

In a second one, and close both afterwards:

```powershell
$env:OLLAMA_HOST = "127.0.0.1:11435"; ollama pull qwen3.5:4b
```

</details>

<details>
<summary><b>2. Prepare the app (once)</b></summary>

From the project folder:

```powershell
cd backend
python -m venv venv
.\venv\Scripts\python -m pip install -r requirements.txt onnx
.\venv\Scripts\python tools\fast_convs.py D:\viva-models\phonemes\model_int8.onnx D:\viva-models\phonemes\model.onnx
.\venv\Scripts\python tools\fast_convs.py D:\viva-models\kokoro\kokoro-v1.0.int8.onnx D:\viva-models\kokoro\kokoro.onnx
cd ..\frontend
npm ci
npm run build
```

The two `fast_convs.py` lines make the models faster on ordinary processors.

</details>

**3. Start it.** From the `backend` folder:

```powershell
$env:VIVA_MODELS = "D:\viva-models"; .\venv\Scripts\python -m app
```

Open <http://127.0.0.1:8750>. The voices and models take about 20 seconds to load.

To look around without any models, run `.\venv\Scripts\python tools\simulated_server.py`. Its voices and
scores are made up, and a yellow bar says so.

## How it works

```mermaid
flowchart LR
  A[Browser page<br>React, TypeScript] <-->|sound, answers| B[Server on 127.0.0.1<br>FastAPI]
  B --> C[Speech recognition<br>Whisper small.en]
  B --> D[Sounds of speech<br>wav2vec2 phonemes]
  B --> E[Examiner's voice<br>Kokoro, US and UK]
  B --> F[Language model<br>Qwen 3.5 4B on Ollama]
  B --> G[(SQLite<br>profiles and results)]
```

For a band, the model weighs every score from 1 to 9 and the app uses the weighted average, which is
steadier than one guess. Pauses, speed and repeats are measured in the sound and change fluency only.
Praise must quote words you really said, and every correction is checked a second time. If a step
fails, that part says "not scored" with the reason.

| Folder | Contents |
| --- | --- |
| `backend/app` | Server, engines, scoring, points, original questions |
| `backend/tools` | Accuracy checks and helpers |
| `frontend/src` | The pages |
| `docs` | Accuracy, design, private papers |

Tests, from `backend` and `frontend`:

```powershell
.\venv\Scripts\python -m pip install -r requirements-dev.txt; .\venv\Scripts\python -m pytest -q
```

```powershell
npx vitest run
```

## Not ready yet

- A Windows installer
- Signing up with a phone number: the pages are ready, but text messages need a paid service
- Using one profile on several computers
- Speaking bands checked against real examiners

## Credits and licences

| Part | Licence |
| --- | --- |
| [Whisper small.en](https://huggingface.co/openai/whisper-small.en), [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M), [wav2vec2 phonemes](https://huggingface.co/facebook/wav2vec2-lv-60-espeak-cv-ft), [Qwen 3.5 4B](https://huggingface.co/Qwen/Qwen3.5-4B) | Apache 2.0 |
| faster-whisper, FastAPI, ONNX Runtime, React, Motion | MIT |
| phonemizer (with eSpeak NG) | GPL 3.0 or later |
| Barlow font | SIL Open Font License 1.1 |
| [speechocean762](https://www.openslr.org/101), used only for measuring and tuning | see its page |

This project has no licence of its own yet, so all rights are reserved for now.

IELTS is a registered trade mark of its owners. Viva is an independent student project and is not
affiliated with or approved by them.

## Author

**AKAYED MD MAZHARUL ISLAM**, Artificial Intelligence, Shanghai University of Engineering Science

AI tools helped to write the code and the texts.
