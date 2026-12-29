<div align="center">

<img src="frontend/public/icon.svg" width="88" alt="Viva 标志">

# Viva 开口

**敢开口，就会进步。考官就在你自己的电脑里。**

离线 AI 英语与雅思风格练习软件：口语、发音、听力、阅读、写作和面试，全部支持中英双语界面。

![离线运行](https://img.shields.io/badge/AI-离线运行-0C7560)
![中英双语](https://img.shields.io/badge/界面-中文_|_English-0C7560)
![口音](https://img.shields.io/badge/语音-美式_|_英式-0C7560)
![Python 3.13](https://img.shields.io/badge/Python-3.13-14323A)
![React 19](https://img.shields.io/badge/React-19-14323A)

[English](README.md) · 简体中文

[功能](#功能) · [准确度](#准确度如何) · [隐私](#隐私) · [运行方法](#运行方法) · [工作原理](#工作原理)

<img src="docs/images/home-zh.jpg" width="900" alt="Viva 首页">

</div>

## 为什么做 Viva

| 问题 | Viva 的做法 |
| --- | --- |
| 很多学习者找不到人练口语 | 考官会听、会追问，随时都在 |
| 多数 AI 口语工具需要付费账号，还要上传声音 | 全部在你的电脑上运行，准备好之后不需要联网 |
| 只有分数，不知道该改什么 | 每条意见都对应你的原话，给出更好的说法和理由 |
| 很多软件总会给出分数，哪怕没有依据 | 无法评分时，Viva 会直接说明 |

## 先看一眼

| | |
| :---: | :---: |
| <img src="docs/images/room.jpg" alt="考场界面：题目、剩余时间和声音线"><br>**考场** | <img src="docs/images/report-top.jpg" alt="口语报告：流利度、词汇和语法分数"><br>**口语报告** |
| <img src="docs/images/pronunciation.jpg" alt="发音练习方式"><br>**发音练习** | <img src="docs/images/sounds.jpg" alt="全部发音图表"><br>**全部发音图表** |
| <img src="docs/images/paper.jpg" alt="AI 编写的阅读练习，采用考试版式"><br>**AI 编写的阅读练习** | <img src="docs/images/intro.jpg" alt="五种自我介绍"><br>**自我介绍** |
| <img src="docs/images/achievements.jpg" alt="成就页面"><br>**成就** | <img src="docs/images/ranks.jpg" alt="段位页面"><br>**等级与段位** |

*报告图中的“学习者”是合成语音，报告是软件对它的真实评价。*

## 功能

### 🎙️ 口语

- 可做完整三部分测试，也可只练一个部分，共四档难度。
- 第二部分有题卡、一分钟准备时间和笔记区。第三部分最多有两个问题会根据你的回答来追问。
- 12 组原创话题，也可以让 AI 现出新话题。
- 自由对话：求职面试、餐厅、会议、闲聊。
- 连接中断或电脑休眠后，考官会等你按“继续”。

报告给出流利度、词汇、语法的分数，以及 10 分制的发音分数。停顿、错误和好的表达会标在你的声音线上，
点开就能看到原话、更好的说法和理由。报告可以打印或保存为 PDF。

### 🗣️ 发音

- **我的薄弱音**：根据你最常出错的音选取单词和句子
- **单词跟读**、**句子跟读**：先听，再说，看看哪些音要改
- **听音辨词**：ship 还是 sheep？
- **说出区别**：读出两个相似词中的一个，看看被听成了哪个
- **单词重音**、**绕口令**、**自选文本**
- 全部发音图表：每个音怎么发，你掌握得怎么样

### 📚 听力、阅读与写作

- 想练多少就生成多少，难度、长度和时限都由你决定。
- AI 会在看不到原答案的情况下把题目重做一遍，不合格的题会被丢弃。通常需要一分钟左右，做题时下一份已在准备。
- 题型包括填空、判断、选择、配对等。
- 写作包括议论文、书信和图表报告，给出分数、修改和建议。
- 两段原创录音可以**用语音作答**：先确认识别结果，再计入答案。
- 答案和剩余时间会自动保存。再回来时，录音停在离开的那一秒，等你按播放。

### 📝 模拟考试

- 听、说、读、写四科，版式与机考相近：计时、题号、标记、高亮、笔记、字号和配色。
- 重做时可以选择与上次完全相同，或打乱题目。
- **Viva 不附带任何已出版的试题。** 它只读取你用自己购买的书整理、存放在自己电脑私人文件夹中的试卷，
  方法见[添加自己的试卷](docs/library.md)（英文）。缺少的试卷会显示“即将推出”。

### 💼 面试与自我介绍

- 求职、技术岗位、实习、大学申请、奖学金、学生签证、兼职与服务岗位、高压面试。输入岗位即可生成专属问题。
- 自我介绍适用于新班级或社团、面试开场、大学或交换项目、会议社交和演讲开场，时长 30 秒、一分钟或两分钟，
  配有步骤、常用句和示例。
- 每个回答都有单独的建议。

### 🏆 学习工具

- **错题笔记**：错误和生词会反复出现，直到你真正记住。可以查词，也可以把改好的句子再说一遍。
- **学习进度**：按科目查看进步和所有历史成绩。
- **1 至 100 级**，11 个段位，各有图标、边框、称号和特权。即使每天都达到上限，升到 100 级也要 400 多天。
- **41 个成就**，每日与每周目标，连续天数和护盾。
- **很难作弊**：经验值只由服务器发放；匆忙、空白、乱猜或反复重做都没有经验值。
- **Buddy** 会在合适的时候提醒休息或给你鼓励，限时考试和录音时绝不打扰。

### 👤 访客与个人资料

- 访客可以浏览所有页面，每项测试每天免费体验一分钟。注册后，刚才的答案会接着用。
- 个人资料包括用户名、邮箱与密码、恢复码和头像，只保存在这台电脑上，可以随时导出或删除。

### 🔑 自己的 AI（可选）

- 支持 Gemini、OpenAI、Claude、DeepSeek、通义千问和 OpenRouter，用来编写练习、问题、讲解和建议。
- 分数始终由内置 AI 给出，因此前后可以比较。
- 密钥由 Windows 加密，不会再次显示。开启后，回答的**文字**会发送给该服务，录音不会。
- 目前只用模拟服务测试过，还没有连接真实服务测试。

### ✨ 整个软件

- 所有页面中英双语；一键切换美式与英式英语的语音和拼写。
- 浅色与深色主题、生动的动画、可关闭的音效（录音时自动静音）。系统设置了减少动画时会自动减弱。
- 支持键盘操作，窄窗口也能正常使用。

## 准确度如何？

数据来自一台笔记本电脑，完整表格和局限见 [docs/accuracy.md](docs/accuracy.md)（英文）。

| 项目 | 结果 |
| --- | --- |
| 朗读句子的发音，125 位未参与调参的说话人 | 与专家评分的相关系数 **0.62**（1 为完全一致） |
| 作文，53 篇有公布分数的文章 | 平均相差 **0.52** 分，77% 在半分以内 |
| “说出区别”，从未听过的说话人 | **95%** 判断正确，约十次中有一次回答“无法判断” |
| 口语分数 | **尚未检验**：我们没有带官方分数的录音 |

修改建议偶尔会出错。所有分数都是 AI 给出的练习估分，不是官方成绩。

## 隐私

- 录音只留在内存中，评分后立即丢弃。
- 成绩保存在本机的一个文件夹里，软件只在 `127.0.0.1` 上运行。
- 除非你开启自己的 AI 服务，否则没有任何内容发送到网上。

## 运行方法

目前还没有安装包，需要几个步骤。测试环境：Windows 11、Python 3.13、Node 26、Ryzen 7 6800H、
RTX 3050（4 GB）。尚未在没有独立显卡的电脑上测试。请预留约 9 GB 磁盘空间。

<details>
<summary><b>1. 准备模型</b></summary>

新建一个文件夹，例如 `D:\viva-models`，放入以下文件：

| 文件夹中的文件 | 来源 |
| --- | --- |
| `whisper-small.en\`：`model.bin`、`config.json`、`tokenizer.json`、`vocabulary.txt` | [Systran/faster-whisper-small.en](https://huggingface.co/Systran/faster-whisper-small.en) |
| `phonemes\`：`model_int8.onnx`、`config.json`、`vocab.json`、`preprocessor_config.json`、`tokenizer_config.json` | [wav2vec2-lv-60-espeak-cv-ft-ONNX](https://huggingface.co/onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX)（模型在 `onnx` 文件夹里） |
| `kokoro\`：`kokoro-v1.0.int8.onnx`、`voices-v1.0.bin` | [kokoro-onnx, model-files-v1.1](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) |

安装 [Ollama](https://ollama.com/download)。Viva 用单独的端口和模型文件夹运行它，所以下载语言模型时也要这样设置。
在一个 PowerShell 窗口中运行：

```powershell
$env:OLLAMA_HOST = "127.0.0.1:11435"; $env:OLLAMA_MODELS = "D:\viva-models\ollama-models"; ollama serve
```

在另一个窗口中运行下面的命令，完成后关闭两个窗口：

```powershell
$env:OLLAMA_HOST = "127.0.0.1:11435"; ollama pull qwen3.5:4b
```

</details>

<details>
<summary><b>2. 准备软件（只需一次）</b></summary>

在项目文件夹中运行：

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

两行 `fast_convs.py` 会让模型在普通处理器上运行得更快。

</details>

**3. 启动。** 在 `backend` 文件夹中运行：

```powershell
$env:VIVA_MODELS = "D:\viva-models"; .\venv\Scripts\python -m app
```

打开 <http://127.0.0.1:8750>。语音和模型大约需要 20 秒加载。

只想看看界面、不装模型，可以运行 `.\venv\Scripts\python tools\simulated_server.py`。此时语音和分数都是模拟的，
页面顶部会有黄色提示。

## 工作原理

```mermaid
flowchart LR
  A[浏览器页面<br>React, TypeScript] <-->|声音与答案| B[本机服务器 127.0.0.1<br>FastAPI]
  B --> C[语音识别<br>Whisper small.en]
  B --> D[音素分析<br>wav2vec2]
  B --> E[考官语音<br>Kokoro，美式与英式]
  B --> F[语言模型<br>Qwen 3.5 4B，由 Ollama 运行]
  B --> G[(SQLite<br>资料与成绩)]
```

评分时，模型会给出 1 到 9 分各自的可能性，软件取加权平均，比只猜一次更稳定。停顿、语速和重复直接从声音中测量，
只影响流利度。表扬必须引用你真正说过的话，每条修改都会再核对一次。某一步失败时，该项会显示“未评分”和原因。

| 文件夹 | 内容 |
| --- | --- |
| `backend/app` | 服务器、引擎、评分、经验值、原创题目 |
| `backend/tools` | 准确度检验与辅助工具 |
| `frontend/src` | 页面 |
| `docs` | 准确度、设计、私人试卷、参赛材料 |

测试（分别在 `backend` 和 `frontend` 中运行）：

```powershell
.\venv\Scripts\python -m pip install -r requirements-dev.txt; .\venv\Scripts\python -m pytest -q
```

```powershell
npx vitest run
```

## 尚未完成

- Windows 安装包
- 手机号注册：页面已做好，但发送短信需要付费服务
- 在多台电脑上使用同一份资料
- 用真实考官的评分检验口语分数

## 致谢与许可

| 部分 | 许可 |
| --- | --- |
| [Whisper small.en](https://huggingface.co/openai/whisper-small.en)、[Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M)、[wav2vec2 音素模型](https://huggingface.co/facebook/wav2vec2-lv-60-espeak-cv-ft)、[Qwen 3.5 4B](https://huggingface.co/Qwen/Qwen3.5-4B) | Apache 2.0 |
| faster-whisper、FastAPI、ONNX Runtime、React、Motion | MIT |
| phonemizer（含 eSpeak NG） | GPL 3.0 或更高版本 |
| Barlow 字体 | SIL 开放字体许可 1.1 |
| [speechocean762](https://www.openslr.org/101)，仅用于检验和调参 | 见其页面 |

本项目尚未选定许可证，目前保留所有权利。

IELTS（雅思）是其权利人的注册商标。Viva 是独立的学生项目，与其无关联，也未获其认可。

## 作者

**AKAYED MD MAZHARUL ISLAM**，上海工程技术大学，人工智能专业

开发过程中使用了 AI 工具协助编写代码和文字。
