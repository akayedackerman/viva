# AI English Speaking Coach

An AI-powered English speaking practice platform developed for the Qiniu × XEngineer Summer Bootcamp.

The system provides real-time English conversation practice, grammar correction, vocabulary analysis, pronunciation confidence tracking, CEFR assessment, and personalized lesson summaries through an interactive voice-based learning experience.

---

## Features

### Scenario-Based Conversation

Users can practice English in realistic situations:

- Technical Job Interview
- Restaurant Ordering
- Business Meeting
- General English Conversation

The AI dynamically adapts its responses according to the selected scenario.

---

### Real-Time Voice Interaction

- Browser Speech Recognition
- Real-Time Speech-to-Text
- AI-Powered Conversation
- Text-to-Speech Playback
- Continuous Voice Practice

Users can communicate naturally without typing.

---

### Grammar & Expression Correction

Each user response is automatically evaluated.

The system provides:

- Grammar Corrections
- Vocabulary Improvements
- Native-Speaker Alternatives
- Error Explanations

Example:

**User**

```text
I have went to company yesterday.
```

**Correction**

```text
I went to the company yesterday.
```

**Natural Version**

```text
I visited the company yesterday.
```

---

### Pronunciation Confidence Tracking

The browser speech recognition engine provides confidence scores that are tracked throughout the conversation.

Metrics include:

- Current Confidence Score
- Average Session Confidence
- Real-Time Pronunciation Analytics

---

### CEFR Level Assessment

The platform continuously estimates the learner's English proficiency level:

- A1
- A2
- B1
- B2
- C1
- C2

CEFR estimates are updated periodically during practice sessions.

---

### Vocabulary Analysis

Vocabulary diversity is measured using:

- Unique Word Count
- Lexical Diversity
- Vocabulary Growth

A vocabulary score is generated in real time.

---

### Real-Time Analytics Dashboard

The dashboard provides:

- CEFR Level
- Vocabulary Score
- Pronunciation Score
- Conversation Turns
- Grammar Alerts

allowing users to monitor their progress during practice.

---

### Lesson Summary Generation

At the end of a session the platform automatically generates:

- CEFR Assessment
- Grammar Score
- Fluency Score
- Vocabulary Score
- Pronunciation Score
- Common Error Types
- Strengths
- Weaknesses
- Personalized Recommendations

---

## Innovation Highlights

### Multi-Agent Language Coaching

The system employs multiple specialized AI agents:

- Conversation Agent
- Grammar Evaluation Agent
- CEFR Assessment Agent
- Lesson Summary Agent

Each agent focuses on a specific educational objective, producing more accurate and targeted feedback.

---

### Real-Time Feedback Pipeline

User speech is processed through parallel asynchronous tasks:

1. Conversation Generation
2. Grammar Evaluation
3. CEFR Assessment
4. Analytics Update

This architecture reduces latency while maintaining high-quality feedback.

---

### Quantifiable Learning Metrics

The platform continuously tracks:

- CEFR Progression
- Vocabulary Diversity
- Grammar Mistakes
- Pronunciation Confidence
- Conversation Activity

allowing learners to measure improvement objectively.

---

## System Architecture

```text
Browser
│
├── Speech Recognition
├── Text-to-Speech
├── WebSocket Client
│
▼
FastAPI Backend
│
├── Conversation Agent
├── Grammar Evaluation Agent
├── CEFR Assessment Agent
├── Vocabulary Analytics
└── Lesson Summary Generator
│
▼
LLM [Qwen-Turbo (Alibaba Cloud DashScope)]
```

---

## Technology Stack

### Frontend

- HTML5
- CSS3
- JavaScript
- Web Speech API
- Speech Synthesis API

### Backend

- Python
- FastAPI
- WebSocket
- AsyncIO
- HTTPX

### AI Model

- Qwen-Turbo
- Alibaba Cloud DashScope
- OpenAI-Compatible API Interface

---

## Project Structure

```text
qiniu-xengineer-ai-speaking-coach
│
├── backend
│   ├── app
│   │   ├── main.py
│   │   ├── config.py
│   │   └── __init__.py
│   │
│   └── requirements.txt
│
├── frontend
│   └── index.html
│
├── README.md
└── .gitignore
```
---
## Demo Video

🎥 Watch the Demo:

[YouTube Demo Video](https://youtu.be/UO3m2FQ7TRU)

---

## Environment Variables

Create a `.env` file inside the backend directory.

```env
AI_API_KEY=your_dashscope_api_key

AI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1

AI_MODEL_NAME=qwen-turbo

PORT=8000

MAX_HISTORY_MESSAGES=20

ENABLE_CEFR_SCORING=true

ENABLE_VOCAB_ANALYSIS=true

ENABLE_LESSON_SUMMARY=true

SUMMARY_TRIGGER_TURNS=10
```

---

## Installation

### Backend

```bash
cd backend

pip install -r requirements.txt

uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### Frontend

Open:

```text
frontend/index.html
```

using:

- Google Chrome
- Microsoft Edge

---

## Usage

1. Start the FastAPI server.
2. Open the frontend page.
3. Select a practice scenario.
4. Click Start Speaking.
5. Practice English through voice interaction.
6. Review real-time feedback.
7. Monitor analytics and CEFR progression.
8. End the session and receive a lesson summary.

---

## Future Improvements

- Advanced Pronunciation Scoring Models
- AI Fluency Assessment
- Multi-Language Support
- Personalized Learning Plans
- Historical Progress Tracking
- Mobile Application Support
- Speech Emotion Analysis

---

## Competition Information

Project Name:

**AI English Speaking Coach**

Developed For:

**Qiniu × XEngineer Summer Bootcamp**

Challenge Topic:

**AI English Speaking Practice Assistant**

Core Capabilities:

- Real-Time Voice Conversation
- Grammar Correction
- Vocabulary Analysis
- Pronunciation Confidence Tracking
- CEFR Assessment
- Lesson Summary Generation
- Scenario-Based English Practice

Architecture:

**Multi-Agent English Coaching System powered by LLM**

AI Model:

**Qwen-Turbo (Alibaba Cloud DashScope)**

---


# 中文介绍（Chinese Version）

## AI 英语口语陪练系统

本项目是为 **七牛云 × XEngineer 夏季实训营** 开发的 AI 英语口语练习平台。

系统结合语音识别、大语言模型、多智能体协同分析和实时学习反馈，为用户提供沉浸式英语口语训练体验。

---

## 核心功能

### 场景化英语对话

支持多种真实场景：

- 技术面试（Technical Interview）
- 餐厅点餐（Restaurant Ordering）
- 商务会议（Business Meeting）
- 日常英语交流（General English Conversation）

AI 会根据用户选择的场景动态调整对话内容。

---

### 实时语音交互

支持：

- 实时语音识别（Speech-to-Text）
- AI 对话生成
- 文本转语音（Text-to-Speech）
- 连续口语练习

用户无需手动输入即可完成完整对话训练。

---

### 语法与表达纠错

系统会实时分析用户表达，并提供：

- 语法纠错
- 词汇优化建议
- 更自然的母语表达
- 错误原因解释

帮助用户快速提升英语表达能力。

---

### 发音置信度分析

基于浏览器语音识别结果计算：

- 当前发音置信度
- 平均发音分数
- 会话级发音表现

帮助用户了解自身口语清晰度。

---

### CEFR 英语等级评估

系统能够动态估计用户英语水平：

- A1
- A2
- B1
- B2
- C1
- C2

并在练习过程中持续更新。

---

### 词汇量分析

系统实时统计：

- 词汇丰富度
- 唯一词数量
- 词汇增长趋势

生成量化词汇评分。

---

### 实时学习数据面板

展示：

- CEFR 等级
- 词汇得分
- 发音得分
- 对话轮次
- 语法错误次数

帮助用户实时掌握学习状态。

---

### 课程总结报告

练习结束后自动生成：

- CEFR 水平评估
- 语法得分
- 流利度得分
- 词汇得分
- 发音得分
- 常见错误分析
- 优势总结
- 改进建议

---

## 项目亮点

### 多智能体英语学习系统

项目采用多智能体架构：

- Conversation Agent（对话智能体）
- Grammar Evaluation Agent（语法评测智能体）
- CEFR Assessment Agent（等级评估智能体）
- Lesson Summary Agent（课程总结智能体）

不同智能体分别负责对话、纠错、评测和总结任务，提高反馈质量与准确性。

---

### 低延迟实时反馈

系统通过异步并行处理实现：

1. 对话生成
2. 语法分析
3. CEFR评估
4. 学习数据更新

保证实时性与交互流畅度。

---

### 可量化学习指标

持续跟踪：

- 英语等级成长
- 词汇增长
- 语法错误率
- 发音表现
- 对话活跃度

帮助用户科学评估学习成果。

---

## 系统架构

```text
浏览器前端
│
├── Speech Recognition
├── Text-to-Speech
├── WebSocket Client
│
▼
FastAPI 后端
│
├── Conversation Agent
├── Grammar Evaluation Agent
├── CEFR Assessment Agent
├── Vocabulary Analytics
└── Lesson Summary Generator
│
▼
LLM [Qwen-Turbo（阿里云 DashScope）]
```

---

## 技术栈

### 前端

- HTML5
- CSS3
- JavaScript
- Web Speech API
- Speech Synthesis API

### 后端

- Python
- FastAPI
- WebSocket
- AsyncIO
- HTTPX

### 大语言模型

- Qwen-Turbo
- Alibaba Cloud DashScope
- OpenAI Compatible API

---

## 应用场景

- 英语口语练习
- 求职面试训练
- 商务英语交流
- 日常英语提升
- 自主学习与评测

---

## 作者

**AKAYED MD MAZHARUL ISLAM**  
Artificial Intelligence  
Shanghai University of Engineering Science

Qiniu × XEngineer Summer Bootcamp Participant

---