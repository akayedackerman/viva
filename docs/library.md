# Adding mock tests from your own books

Viva ships without any published test. The IELTS Mock section reads papers from a private
folder on the learner's computer, `library` inside the models folder (or the folder named in
`VIVA_LIBRARY`). Papers in it may be protected by copyright: use only books you own, for your
own practice, and never add the folder to this repository or to an installer.

```
library/
  index.json                 written by the checker
  7/1/                       book 7, test 1
    listening.json  reading.json  writing.json  speaking.json
    answers.json             {"listening": {"1": "...", ...}, "reading": {...}}
    l1.mp3 ... l4.mp3        one recording for each listening part
    q11.webp  w1.webp        pictures that a question or task names
```

Every paper has `issues`, a list of known problems. It must be empty before the paper is offered.

- **Listening and reading:** `parts`, each with `n` and `groups`. Reading parts also have `title`,
  `lead` (subtitle, optional) and `paras` (`text`, and `letter` for lettered paragraphs).
- **Writing:** two `tasks` with `text`, `pictures`, `words` and `minutes`.
- **Speaking:** `part1` (`title`, `questions`), `card` (lines of the cue card), `part3`.

A group has `first`, `last`, `ask` (instruction lines) and one `kind`:

| Kind | Question | Also needs |
| --- | --- | --- |
| `gap` | Fill in notes, a table, a flow chart or a picture | `lines` or `table`, sometimes `options` |
| `judge` | True / False / Not given, Yes / No / Not given | `items`, `options` |
| `choice` | One of A, B, C, D | `items`, each with `options` |
| `multi` | Choose two or more | `text`, `options`, `pick` |
| `match` | Headings, people, paragraphs, map labels | `items`, `options` |

The exact types are in `frontend/src/types.ts`. In `answers.json`, "(the) sea / ocean" accepts
"sea", "the sea" and "ocean".

Check a library, then write its index:

```
python backend/tools/check_library.py E:/viva-models/library
python backend/tools/check_library.py E:/viva-models/library --write
```

The checker names missing numbers, answers, pictures and recordings. A paper that is not
complete is shown as "Coming soon".
