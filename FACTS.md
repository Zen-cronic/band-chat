# Facts

The numbers the README gives from the saved test runs, where each comes from, and how it's checked. `npm test` runs `test/facts.test.ts`. That test recomputes every number in the table below: message reads from the raw answers in `eval/edit-requests/results/` with the scorer in `src/eval/score-edits.ts`, and song plans from the raw answers in `eval/producer-device/results/` with the song checker (`checkArrangement` in `src/music/validator.ts`). For each claim it checks three things: the number is still the one stated, its row below gives that number, and the README sentences that give it still do. If a result file changes a number, or one of those rows or sentences stops saying it, the test fails.

The word list is run fresh from `src/ai/keywords.ts` on every test run. It isn't read from a file. The message counts come from `eval/edit-requests/cases.json`.

| Id | Claim in the README | Number | Source (raw answers) |
|---|---|---|---|
| F1 | Messages read right on this computer (right member and every asked direction) | 43/50 | `2026-11-22-on-device.json` |
| F2 | Messages answered on the device | 50/50 | `2026-11-22-on-device.json` (`source: on_device`) |
| F3 | Median time on this computer | 1.5 s | `2026-11-22-on-device.json` (`ms`) |
| F4 | The word list on the same messages | 14/50 | `src/ai/keywords.ts`, run in the test |
| F5 | The cloud model (gemini-3.5-flash-lite) on the same messages. It answered 46, and all 46 answers were right. The other 4 got no answer: 3 rate-limit errors and 1 server error | 46/50 | `2026-11-22-cloud.json` |
| F6 | Everyday scenes: on this computer, word list, cloud. The cloud got no answer for 3 scenes and was right on the other 12 | 11/15, 0/15, 12/15 | the three above |
| F7 | Settings moved that should have been left alone: on this computer, word list, cloud | 16/47, 0/47, 0/47 | the three above |
| F8 | Median time in the cloud, measured right after the free tier's rate limit was hit: 29 of the 46 answers come from a second pass run just after the first pass hit the limit. The first pass's 17 answers had a median of 0.9 s | 3.5 s | `2026-11-22-cloud.json` (`ms`), `2026-11-22-cloud-first-pass.json` |
| F9 | Apple's on-device model, full request, first then second prompt | 30/50, then 18/50 | `2026-11-22-ios-on-device.json`, `2026-11-22-ios-retest.json` |
| F10 | Apple's model picking the member on the 43 messages whose member it decides (all but the 7 that start with "@name"), first then second prompt | 41/43 and 43/43 | the two iOS files, with `parseMessage` from `src/chat-words.ts` |
| F11 | Apple's model picking the member on all 50, first then second prompt | 46/50, then 50/50 | the two iOS files |
| F12 | Song plans from Chrome's built-in model (the Producer's fallback) that the checker left unchanged, and their median time | 10/10, 6.6 s | `eval/producer-device/results/2026-11-24-producer-device.json`, checked with `checkArrangement` in the test |
| F13 | On the 46 messages both answered: right member and direction in the cloud, then on this computer, and the same for everyday scenes | 46/46 and 39/46, scenes 12/12 and 8/12 | `2026-11-22-cloud.json`, `2026-11-22-on-device.json` |
| F14 | The test messages, written by a separate AI agent (claude-opus-5-5) that never saw the app's prompt: plain edits, everyday scenes, negations and complaints, and messages for the whole band | 20, 15, 10, 5 of 50 | `eval/edit-requests/cases.json` |

F10 counts only the messages whose member the model decides. The app sets the member in code when a message starts with "@name" or "name:" (`parseMessage` in `src/chat-words.ts`), as 7 of the 50 do. The model decides the other 43, including messages that open with a plain name or part, like "gus play it like a lazy sunday doing laundry". The test picks the 43 with the same `parseMessage`.

## Checked by hand, not by the test

The test can't rerun these.

### On a real phone

- **Android app, Pixel 8a, 2026-11-23:**
  - Debug build: 3 of 3 messages answered in the cloud.
  - Release build, fresh install: 3 of 3 answered, with App Check through Play Integrity alone.

### In Chrome on a computer

- **2026-11-23:**
  - The built-in model replied in 6.2 s for the first message after loading, then 3.1 s.
  - On a fresh profile, pressing Play started the model download.
