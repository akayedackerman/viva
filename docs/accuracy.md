# What we have measured

Measured on 29 December 2026 on one laptop (Ryzen 7 6800H, RTX 3050 4 GB).

## Pronunciation: tested against experts

Data: speechocean762 (OpenSLR 101), English sentences read by Mandarin speakers and scored
by five experts. Tuning used one group of speakers. The results are for 125 different speakers.

| Correlation with expert scores (1 = perfect) | Result |
| --- | --- |
| Reading aloud, words known (600 sentences) | 0.62 (95% range 0.54 to 0.69) |
| Average per speaker, 5 or more sentences (58 speakers) | 0.79 |
| Free speech, the app recognises the words (300 sentences) | 0.55 (95% range 0.44 to 0.64) |
| Single words | 0.42 |

- Average error is 0.90 on the 10-point scale. Always guessing the average would give 1.12.
- When the app flags a word as unclear, experts agreed about half the time. It finds about
  one weak word in ten, so an unflagged word is not proof of good pronunciation.
- The free-speech test still used sentences that were read aloud, not real conversation.
- The experts' 10-point scale is not an IELTS band. We have no data that links the two.

Repeat it: `backend/tools/evaluate_pronunciation.py`. Fitted values: `backend/app/data/pronunciation.json`.

## Pronunciation practice: single sounds and similar words

The same data, with speakers that were not used for tuning.

| Feedback on single sounds | Result |
| --- | --- |
| Good sounds that are flagged by mistake | 1.7% |
| Flagged sounds that experts also rated as bad | 47% |
| Bad sounds that are found | 24% |
| Correlation of the sentence score with experts | 0.60 |

So a flag is a hint, and a sound that comes back again and again means more than one flag. Most bad sounds are missed.

"Say the difference" asks for one of two similar words, such as ship and sheep. With speakers it had
never heard it was right 95% of the time, and it answers "can't tell" about once in ten. Of the 32 pairs of
sounds, 27 are judged. The other five were not reliable, so they can be practised but are not judged.

Repeat it: `backend/tools/evaluate_sounds.py`, `backend/tools/fit_contrasts.py`. Fitted values: `backend/app/data/contrasts.json`.

## Essays: compared with published bands

Data: 53 essays with a published official band, kept privately and not in this repository.

| Measure | Result |
| --- | --- |
| Average distance from the official band | 0.52 |
| Within half a band | 77% |
| Within one band | 92% |
| Correlation (1 = perfect) | 0.62 |
| Always guessing the average band | 0.67 average distance |

- The marker's scale was fitted on these same 53 essays, so the table is a little kind. Leaving out
  one essay at a time gives 0.52 to 0.53, 72 to 75% and 92%. Fitting on half and testing on the
  other half gives 0.54 to 0.63, 58 to 70% and 92 to 93%.
- 53 essays is a small set, and most of them lie in the middle bands. Very weak and very strong
  essays are the least certain.
- Empty, copied, repeated and off-topic texts get low bands.

Repeat it with your own essay file: `backend/tools/evaluate_writing.py`.

## Speaking bands: order checked, accuracy not measured

We have no recordings with official scores. We wrote reference answers for bands 3 to 8.5
ourselves. The app put them in the right order, within about one band of what we intended.
This shows that the scale separates levels. It does not show that a band matches an examiner's.

- An answer that is off topic loses at most one band for each criterion, and the learner is told.
- Hesitation and speed change fluency only.

## Corrections: a second look removes false ones

A small model also "corrects" good English. Each correction is now checked a second time. The
threshold was chosen on 40 sentence pairs and then tested on 40 new ones written by us:

| New pairs | Kept |
| --- | --- |
| Real mistakes | 18 of 20 |
| False corrections of good English | 0 of 20 |

The sample is small, so a wrong correction can still appear now and then.

## Made-up exercises

New exercises are checked before a learner sees them: every answer must rest on words
that really are in the text, and the model must reach the same answer again without seeing the
first one. We have not measured how many faulty ones still get through.
