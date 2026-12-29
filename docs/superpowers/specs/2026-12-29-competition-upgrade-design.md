# Competition upgrade: design

Status: approved 29 December 2026, then changed the same day by the owner:
**an offline Windows app instead of a website**, with a local AI through Ollama for now,
**a US / UK English switch**, and **listening tests answered by voice or typing**. This
version includes all three. Later the same day the owner added profiles, a mock section,
unlimited practice, interviews and levels: see section 1a.
Mockup: [docs/design/mockup.html](../../design/mockup.html) (sample data, no microphone).

## 1. Why

Turn the speaking coach into a product good enough to be recommended from SUES to
the national round of the College Students' Network Culture Festival, track
数智新技艺, category 自主研发应用 (self-developed application).

Success means a judge installs one app, takes a realistic speaking test in English with
no internet and no setup, reads clear feedback in Chinese or English, and finds nothing
that is faked.

Decided by the project owner: IELTS-style practice, Chinese and English, a
professional animated interface, high accuracy, a new repo description, a standalone
offline app that needs no technical setup, and both US and UK English.

Everything marked *(my call)* is a proposal and can be changed.

## 1a. Added by the owner on 29 December 2026

- **Profiles on this computer:** username with email and password, a recovery code, picture,
  progress, and continuing an unfinished test. Phone codes need a paid SMS service and are
  shown as "Coming soon".
- **IELTS Mock:** choose book, test, then skill. Laid out like the computer-based test, with our
  own colours and no official branding. Papers come from the learner's private library
  ([docs/library.md](../../library.md)) and are never part of the repository or the installer.
  A retake can repeat the paper exactly or mix it. Missing papers say "Coming soon".
- **Unlimited practice** in four skills. The local AI writes new exercises, which are checked
  before they are shown. The learner sets length, time and difficulty.
- **Interviews** and a **self-introduction trainer** for different needs and lengths.
- **Levels 1 to 100**, a rank with icons and titles every 10 levels, achievements, goals and daily
  streaks. The server alone gives points, for finished and marked work, with a daily limit.
  Someone who controls the computer can still alter the files; the app detects that, it cannot prevent it.
- **Notebook** of mistakes and words, progress charts by skill, and Buddy, who suggests a break
  or cheers after a while, never during a timed test or a recording.
- **Guests** can look at every page and try each test free for one minute a day. After that a window
  asks them to sign up or sign in, and they go on with the same answers. Marks need a profile.
  The minute is counted by the server, so reloading the page does not give more.
- **Pronunciation:** eight kinds of practice (weak sounds, words, sentences, hear the difference, say
  the difference, word stress, tongue twisters, own text) and a chart of every sound. Measured against
  expert ratings: 1.7% of good sounds are flagged by mistake; 47% of the flagged sounds are really bad;
  24% of all bad sounds are found. "Say the difference" was right 95% of the time with speakers it had
  never heard, and says so when it cannot tell (about 1 in 10). Five pairs of sounds are not judged,
  because they were not reliable.
- **Own AI service** (optional, off by default): Gemini, OpenAI, Claude, DeepSeek, Qwen or OpenRouter
  with the learner's own key. It writes exercises, questions, explanations and advice. Marks always
  come from the built-in AI. If the service fails, the built-in AI does the work and the learner is told.
- **Sound rules:** one voice at a time; leaving a page stops it; nothing speaks and no clock runs by
  itself after someone comes back to a test. The learner presses play.

## 2. Facts this design rests on

| Fact | Source |
|---|---|
| Entries are due 15 January 2027 by email, submitted by the college | SUES notice |
| Up to 4 authors and 2 teachers. The work must have been published online between 15 October 2025 and the deadline | SUES notice |
| Entries must be on a new-media platform. Douyin or Bilibili posts need `#大学生网络文化节` and `@校园好网民` | SUES notice |
| Detailed track rules are on dxs.moe.gov.cn, which refused our request. **They have not been read** | - |
| Test: Part 1, 4-5 min. Part 2, 3-4 min including 1 min preparation and about 2 min talk. Part 3, 4-5 min. Total 11-14 min | ielts.org |
| Four equally weighted criteria. The published descriptors use whole bands | ielts.org |
| speechocean762: 5,000 English sentences by 250 Mandarin speakers, scored by five experts. Free, including commercial use | OpenSLR 101 and its paper |
| Whisper speech recognition tends to drop "um" and "uh" | CrisperWhisper paper |
| Ollama's Windows installer is 2.1 GB (v0.40.26) | GitHub release |
| IELTS and 雅思 are registered trade marks. Official material may not be republished | ielts.org legal page |

### What the current app does (tested 29 December 2026 with the AI unreachable)

- "Yesterday I have went to the big market... we buyed..." came back as **no error**.
- Pronunciation showed 80. That is a default, not a measurement.
- The report gave 70 for grammar, fluency and vocabulary, and saved it to history.
- Anyone can read any learner's history by typing their username.
- The page only connects to `localhost`.
- `.env` is tracked by git, so a real key could be published by accident.

## 3. Approaches

| | Approach | Trade-off |
|---|---|---|
| A | Extend the current single page | Quickest start. One 1,464-line page cannot carry a timed exam, two languages and tests |
| **B** | **Keep the Python server, split it into modules, rebuild the page in React + TypeScript** | More work first, but keeps what works and can be tested. **Chosen** *(my call)* |
| C | Rewrite everything in one JavaScript framework | Throws away working code 17 days before a deadline |

How people get it: first a live link, then changed by the owner to an offline app. The
video is still needed for the publishing rule.

The page runs inside a normal Windows window (pywebview, using the WebView2 that ships
with Windows 11) and talks only to the Python program on the same computer *(my call)*.
Electron would also work but adds a whole second browser to the download.

## 4. What the user gets

**Home.** Start a full mock test, practise one part, or open free conversation (the
four current scenarios). A sample report opens without a microphone or a test.

**Exam room.**
- Microphone check first, with a level meter and playback.
- Part 1: questions on two or three familiar topics.
- Part 2: cue card, 1 minute to prepare with a notes box, up to 2 minutes to talk,
  then one or two follow-up questions.
- Part 3: discussion linked to the Part 2 topic. The AI examiner asks follow-ups
  based on what was said.
- The exam is always in English. No corrections appear during it.
- If the connection drops, the test resumes at the current question.

**Report.**
- Three criteria in whole bands: fluency, vocabulary and grammar. Pronunciation is shown
  beside them, out of 10. The overall is the average of the three bands, rounded to the nearest
  half band, with .25 and .75 rounding up. ielts.org states that rule for the overall
  test result; using it for Speaking alone is our assumption, and the page says so.
- The voice line of the talk, with marks where pauses, errors and strong phrases
  happened. Each opens the quote, a better version, and the reason.
- Two or three things to practise next, and progress across tests.
- Labelled "practice estimate made by AI, not an official score".

**US and UK English.** One switch changes the examiner's voice, the question wording and
spelling, and the spelling in feedback. Scoring accepts both: "flat" and "apartment" are
equally right, and each word is compared with both accents and keeps the better match.
Mixing the two is never marked as an error.

**Listening tests.** Original recordings played once in the chosen US or UK voice, with
questions to answer while listening. Learners speak the answer, using the same offline
recognition, or type it.
- A spoken answer appears as text and can be corrected before it is final, so a recognition
  mistake never costs a mark.
- Both spellings count: "colour" and "color". So do "15" and "fifteen".
- The result is the number correct, with the transcript and the line that held each answer.
  No band is shown, because the official conversion differs from test to test.
- To start: two sets of ten questions. Built after the speaking test works, so it
  cannot put the deadline at risk *(my call)*.

**Languages.** Every screen, error message and explanation in Simplified Chinese and
English, switchable at any time. A test fails if either language misses a text.

**Question bank** *(my call)*. At least 12 original topic sets, written for this
project. Four are about telling China's stories in English (water towns, festivals,
campus life, local food), because the festival encourages that theme.

**Name** *(my call)*. Working name **Viva 开口**: a viva is a spoken exam, and 开口
means to open your mouth and speak. The name avoids the IELTS trade mark. We say in
plain text that it practises the IELTS Speaking format and is not affiliated.
We still need to check that the name is free.

## 5. How scoring works

Everything runs on the learner's computer.

1. The app records 16 kHz audio in memory.
2. Whisper (small.en) writes the transcript with a time for every word.
3. A phoneme model listens to the same audio. For each word we measure how closely the
   sounds match the US or UK pronunciation, whichever is nearer.
4. Plain code measures speech rate, pauses, fillers, repetition and vocabulary range.
5. The local language model grades fluency, vocabulary and grammar against a rubric in
   our own words, using those measurements. It must quote the learner for every claim.
   Any quote not found in the transcript is thrown away.
6. For each band the model weighs every score from 1 to 9 and the weighted average is used. This replaced
   three gradings with a median.

**No invented scores.** If a step fails, that criterion says "not scored" with the reason,
there is no overall band, and nothing is saved as a result. Very short answers are "not
enough speech to score".

**Accuracy check, in three parts.**
- Pronunciation: compared with the expert scores in speechocean762, on speakers kept out
  of tuning. We publish the correlation. This is a real test on Mandarin speakers. If it
  is too weak to be useful, the app shows word-level hints and no pronunciation band.
- Essays: compared with 53 published bands, average distance 0.52 (`docs/accuracy.md`).
- Speaking: needs recordings with a real score. Until we have them, the app says that its
  speaking band is not tested against examiners. Target: within half a band on average.

**Known limit.** A language model small enough for a normal laptop judges less well than a
large cloud model. The accuracy check will show by how much, and the app will say so.

## 6. Look

As in the mockup. The voice line is the one bold element; all else is quiet.
Deep teal ink on pale mist, jade for the voice, amber for time, red for corrections.
Light and dark. Fonts are open-licensed and hosted by us, because Google's font
service is unreliable in mainland China. At the owner's request motion is rich and
interactive, with sound effects that can be switched off and are silent while an answer is
recorded. Motion is off for people who ask for reduced motion.
Works on phones and by keyboard, with WCAG AA contrast.

## 7. Safety and privacy

- No online accounts, no cloud, no internet needed after installation. Profiles and history are one file on the
  learner's computer.
- Audio stays in memory and is dropped after scoring. Learners can delete their history.
- A short notice before the first recording says that nothing leaves the computer.
- AI voice and feedback are labelled as AI-generated.
- `.env` leaves git and is replaced by an example file with no secrets.
- The app listens only on 127.0.0.1, so other devices on the network cannot reach it.
- No running cost.

- **Own AI service:** only text is sent, only while the learner has switched it on, and the page says so
  before. The key is encrypted with Windows (tied to the Windows account), sent only to its own service,
  and never shown, exported or logged.

## 8. The app people install

**Goal: install, open, press start.** No terminal, no keys, no settings.

- **Now, with Ollama:** the app finds Ollama and starts it if needed. If it or the model
  is missing, one screen with one button fixes it and shows progress.
- **For release** *(my call)*: one Windows installer that already contains the speech
  models, the language model and a small engine, so nothing is fetched on first start.
  Hugging Face is hard to reach from mainland China, so first-start downloads are a risk.
- The language model sits behind one small interface, so Ollama can be swapped out.
- Minimum computer: Windows 10 or 11, 8 GB of memory, no graphics card. To be confirmed
  by testing. The app checks at first start and warns plainly if the computer is too slow.
- The installer is not code-signed, so Windows will show a warning. Signing costs money;
  the README will explain the warning honestly.

## 9. Testing

- Unit tests for timing, rounding, measurements, quote checking and "not scored".
- Recorded-audio tests of the full exam with the outside services simulated.
- Tests with the real local models before release.
- Interface tests in Edge at several window sizes, in both languages and both Englishes.
- Install test on a clean Windows account with the network switched off.
- Tests run on every push to GitHub.

## 10. Repository

A README in Chinese and English. The repository is called `viva`.

## 11. Not included

Languages other than Chinese and English. Phone
and Mac apps. A website. Online accounts. Any claim of an official score.

It would be a failure, even if everything ran, to show a judge a made-up number or to
have the app fail to start on a judge's computer.

## 12. Order of work

1. **Prove the risky part:** pronunciation scoring against expert scores, a local voice in
   both accents, and grading quality of a small local model.
2. Server: exam flow, scoring, privacy.
3. Interface: exam room, report, both languages, both Englishes.
4. Accuracy check and tuning.
5. Listening tests.
6. Windows installer, tested offline on a clean account.
7. README.

If time runs short, cut in this order: the second listening set, progress across tests, slides, extra topic sets.
Never cut "not scored", the privacy notice or the accuracy check.

