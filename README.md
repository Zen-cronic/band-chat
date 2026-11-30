# Jamigo

A music app where you text an AI band what to play, on the web, Android and iPhone. They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song.

**Try it:** https://bandchat-hybrid-2026.web.app/app/ (Chrome on a desktop computer, no sign-in). About Jamigo: https://bandchat-hybrid-2026.web.app/


**43 of 50 messages read right on this computer.** Chrome's built-in model, through Firebase AI Logic, turned 43 of 50 everyday band messages into the right band member and the right musical directions. All 50 were answered on the device, with a median of 1.5 s. On the same messages a word list scored 14 of 50, and the cloud model (gemini-3.5-flash-lite) scored 46 of 50: all 46 of its answers were right, and the other 4 calls failed (3 on the free tier's rate limit, 1 on a server error). A separate AI agent (claude-opus-5-5) wrote the 50 messages and their expected answers without seeing the app's prompt. [How we measured it](#how-we-measured-it).

## Where each job runs

| Platform | Read a message | Arrange a song | What you see |
|---|---|---|---|
| Web (Chrome on a computer) | On the computer first (PREFER_ON_DEVICE); the cloud when Chrome's model isn't there or fails on a message | Cloud first; Chrome's built-in model (ONLY_ON_DEVICE) when the cloud fails | Every reply: "On this computer" or "In the cloud" |
| Android | On the phone first where it has Gemini Nano (PREFER_ON_DEVICE); the cloud on our Pixel 8a, which has none | Cloud | Every reply says where it ran |
| iPhone | Apple's on-device model picks who and the mood on the phone; the cloud reads how the settings move | Cloud | Every reply says which part ran where |

"This computer only" (in More, under "Where replies run") keeps every message and the song plan on the computer.

Your band is a group chat. Gus (drums), Nell (bass), Otis (keys) and Wren (melody) loop a two-bar groove. Message one of them, "@gus bouncier" or "@otis like a rainy walk to school", and they play the change from the next bar. When you're online, the Producer turns your loop into a whole song, and you can download it as a MIDI file.

## Gallery

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/gallery/01-thumbnail.png" alt="Message Gus the drummer and Chrome's built-in model reads it on your computer: 43 of 50 everyday messages read right."><br>Message Gus the drummer and Chrome's built-in model reads it on your computer: 43 of 50 everyday messages read right.</td>
    <td width="50%" valign="top"><img src="docs/gallery/02-room.png" alt="Gus, Nell, Otis and Wren loop a two-bar groove. Message one in plain words and code writes their new part."><br>Gus, Nell, Otis and Wren loop a two-bar groove. Message one in plain words and code writes their new part.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/gallery/03-heard.png" alt="Every change it heard is a chip you can tap to undo. The last line says where the message was read and how fast."><br>Every change it heard is a chip you can tap to undo. The last line says where the message was read and how fast.</td>
    <td width="50%" valign="top"><img src="docs/gallery/04-number.png" alt="50 messages a separate AI agent wrote: 43 read right on this computer, 14 by a word list written before the messages."><br>50 messages a separate AI agent wrote: 43 read right on this computer, 14 by a word list written before the messages.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/gallery/05-offline.png" alt="Wi-Fi off in Chrome: the band still answers on this computer. Only the Producer, which arranges songs in the cloud, waits."><br>Wi-Fi off in Chrome: the band still answers on this computer. Only the Producer, which arranges songs in the cloud, waits.</td>
    <td width="50%" valign="top"><img src="docs/gallery/06-song.png" alt="gemini-3.5-flash-lite plans the sections in the cloud. Code checks key and tempo, then the song is a MIDI file."><br>gemini-3.5-flash-lite plans the sections in the cloud. Code checks key and tempo, then the song is a MIDI file.</td>
  </tr>
</table>

## How it works

![How Jamigo works: the model on your computer picks what to change, code writes the notes, and the cloud arranges the song. On phones, the same band runs in the Android and iPhone apps: Gemini Nano first on Android where the phone has it, and on iPhone Apple's model picks who and the mood where Apple Intelligence is on](docs/architecture.png)

The model on your computer only decides **who** a message is for and **which way** four settings move. Code writes every note.

| Step | Where it runs | What it does |
|---|---|---|
| Read the message | **On this computer**: Chrome's built-in model through Firebase AI Logic hybrid inference (`InferenceMode.PREFER_ON_DEVICE`, or `ONLY_ON_DEVICE` with "This computer only"). A JSON schema (`responseConstraint`) constrains the answer. Without the built-in model, `gemini-3.5-flash-lite` answers in the cloud | Returns the member, density, register, swing and brightness (each from -2 to 2), and a mood |
| Write the notes | Code, in the browser (`src/music/compose.ts`) | Moves each setting's own measure the asked way: notes per bar, average pitch, share of notes off the beat, and how hard notes are played. A seed from the message picks among equally good choices, so "Another take" sounds different |
| Check | Code (`src/music/validator.ts`) | Key, range, grid, notes per step, and clashes on the beat. The composer keeps clear of every check, and any fix would show in the chat |
| Arrange a song | **In the cloud first**: a plain cloud call through Firebase AI Logic with the Gemini Developer API (no hybrid inference mode). The model name comes from Remote Config (`bandchat_producer_model`, default `gemini-3.5-flash-lite`). If that call fails on a rate limit that waiting doesn't clear, a server error ("high demand"), no connection, or no answer in 25 s, and Chrome's built-in model is ready, the app's own code (`planSong` in `src/ai/producer-params.ts`) asks that model with `InferenceMode.ONLY_ON_DEVICE`. An App Check refusal or a bad request never falls back: the chat shows it. With "This computer only", the built-in model always plans it | Plans 3 to 6 sections: who plays in each, the energy, and drum fills. Code keeps the key, the tempo and a length of 45 to 120 seconds |
| Sound | Code, in the browser | Tone.js with bundled samples. No AI makes audio |
| Keep it | Code (`src/music/midi.ts`) | A standard MIDI file of the song or the loop |

- **What was heard:** each reply shows it as chips ("Busier", "Lower", "Mood: calm"). Tap a chip to take that change back out.
- **The reply line:** code writes it from those chips, so it never claims a change the notes don't make.
- **Where it ran:** each reply says, for example "On this computer, Gemini Nano in Chrome, 1.5 s" or "In the cloud, gemini-3.5-flash-lite, 1.6 s". This comes from the SDK's `inferenceSource`, and the header follows the latest reply: "On this computer", "In the cloud", or "No reply that time". The 43/50 was measured on Chrome's default Gemini Nano with no flags turned on.
- **If this computer's model fails on a message** (in "Auto", online), the cloud reads it once, and the reply says "In the cloud (gemini-3.5-flash-lite), after this computer's model didn't answer". It counts as a cloud reply. With "This computer only", nothing goes to the cloud.

**The first message is quick too.** Chrome's built-in model takes several seconds to start after it has sat unused. Jamigo starts it in the background when you press Play (on this computer only, never in the cloud, and not counted as a reply). Measured on the same Mac after the model had been unused for 6 minutes:

| First message | Without the start-up | With it |
|---|---|---|
| Sent 4 s after Play | 9.4 s, 11.9 s | 6.1 s, 8.4 s |
| Sent 10 s after Play | not measured | 2.6 s |

Once it's running, replies take about 1.5 s. A Remote Config switch, `bandchat_warm_session`, turns the start-up off.

**Why each step runs where it does:**
- **Read a message: on this computer first** (`PREFER_ON_DEVICE`, "Auto"). It's free, works offline in Chrome on a computer, and has no usage limit. Speed isn't the reason: this computer's median was 1.5 s, and the cloud's 3.5 s was measured right after the free tier's rate limit was hit; before the limit, the cloud's first 17 answers had a median of 0.9 s. The cloud model is more accurate (on the 46 messages both answered: cloud 46, this computer 39), and the chips that undo each change are why the device is still the default. "This computer only" (`ONLY_ON_DEVICE`) keeps every message on the computer. Sending every message to the cloud (`PREFER_IN_CLOUD`) would get 7 more of those 46 right at the cost of all of that.
- **Arrange a song: in the cloud first.** The Producer needs the whole band at once and a longer plan. When the cloud can't plan it (a rate limit that waiting doesn't clear, "high demand", no connection, or no answer in 25 s) and Chrome's built-in model is ready, that model plans the song instead, under a tighter schema (3 to 6 sections, whole loops). The song card then says "On this computer (Gemini Nano in Chrome), after the cloud couldn't plan it". Other cloud errors, such as an App Check refusal, are shown as they are. **10 of 10 test plans needed no fix from the checker, median 6.6 s** ([how](#the-producer-on-this-computer)). Its plans are plainer than the cloud's, which is why the cloud goes first. With "This computer only", the built-in model plans every song and nothing goes to the cloud. Offline in Auto, the Producer waits for a signal. A Remote Config switch, `bandchat_producer_fallback`, turns the fallback off.

**Why the split:** an earlier version asked the on-device model to write the notes itself. It mostly copied the old part, repeated it, or wrote a plain scale. Choosing a direction is a job the model does well. Writing the music is a job code does reliably.

### Firebase products used

| Product | Job |
|---|---|
| Firebase App Check | Only Jamigo can call the cloud models: reCAPTCHA Enterprise on the web, Play Integrity on Android, App Attest on iPhone, enforced for Firebase AI Logic (see [Security](#security)) |
| Firebase AI Logic (hybrid inference, web) | Reads every message on the device, with the cloud as the fallback. Starts Chrome's model download on the first Play (`initializeDeviceModel`). Arranges songs in the cloud, with Chrome's built-in model (`ONLY_ON_DEVICE`) when the cloud can't or "This computer only" is on |
| Firebase AI Logic (Android SDK, hybrid) | In the Android app, the same jobs: `PREFER_ON_DEVICE` for messages, the cloud for songs. The on-device half is untested on a phone: our Pixel 8a has no Gemini Nano |
| Firebase AI Logic (iOS SDK) | In the iPhone app: Apple's on-device model (`.systemModel()`) picks who and the mood on the phone; gemini-3.5-flash-lite reads the settings and arranges songs in the cloud |
| Firebase Remote Config | Holds both cloud model names (web, Android and iPhone) and the web app's feature switches (a published template), so they can change without a release. The iPhone app uses a newly fetched name from its next launch, so a reply always names the model that answered |
| Firebase Performance Monitoring | Web app only (the phone apps send no traces). One trace per reply (`band_edit`) and per song plan (`band_produce`), tagged with where it ran. It shows the on-device half, which AI monitoring can't see. No message text is attached (`src/ai/trace.ts`) |
| AI monitoring (Firebase console) | Requests, latency and errors for the cloud half |
| Firebase Hosting | Serves the About page at https://bandchat-hybrid-2026.web.app and the web app at /app/. A service worker keeps the app's own files, so a reload with no signal still opens it in Chrome (`src/sw/offline.ts`); it never stores a model, Firebase or App Check call |

Not used, on purpose:
- Authentication and Firestore: there are no accounts and no database.
- Cloud Storage and Analytics.
- gemini-4-hydrogen: its free tier allows about 20 requests a day per project, too few for a band that answers every message. The code refuses any hydrogen model name, even from Remote Config.

## Security

Mapped to Firebase AI Logic's security checklist:
- **App Check is enforced for Firebase AI Logic on every platform:** reCAPTCHA Enterprise on the web, Play Integrity in the Android release build, App Attest in the iPhone release build. Debug tokens are only for local builds, and none is in the repository.
- **The web builds check themselves for a debug token.** `npm run build`, `npm run build:ios` and the Android app's web build (`bundleWeb` in `android/app/build.gradle.kts`) fail, and delete what they built, if it sets the App Check debug token or holds a token value from a local env file (`.env*` in the repo root and in `ios/`) or from a shell variable ending in `APPCHECK_DEBUG_TOKEN`. Source maps are checked for token values only. Firebase Hosting runs the same check on `dist` before a deploy (`scripts/check-no-debug-token.ts`, tested in `test/release-guard.test.ts`).
- **No secrets in the code.** The Firebase config is public by design.
- **Model names come from Remote Config** in the web, Android and iPhone apps, and are checked before use: never a hydrogen model in any app, and only Gemini model names on the web and iPhone (`src/ai/model-names.ts`, `ios/BandChat/ModelNames.swift`, `Models.kt`).
- **Cloud calls are paced** under the free tier (at most 12 a minute from one tab), and a rate-limit answer is waited out, not retried at once. For a song, if the limit still holds after that, or the wait would be over a minute, Chrome's built-in model plans it when it's ready.
- **What leaves the device.** Jamigo has no accounts and no database. A message leaves your computer only when the cloud model reads it, and the reply then says "In the cloud". "Make it a song" sends the band's notes and your request to the cloud, even when Chrome's built-in model ends up planning the song (its card then says the cloud couldn't plan it). With "This computer only", nothing is sent. AI monitoring is on for this project, so cloud requests and their answers can be kept in the project's Cloud Logging for up to 30 days. Messages read on your computer aren't sent anywhere.
- Not done yet: one-time App Check tokens (replay protection) and an API key limited to Jamigo's own addresses.

## On iPhone

The iPhone app shows the same band and chat in a web view, and the app itself makes the AI calls with the Firebase AI Logic iOS SDK (`firebase-ios-sdk` 12.19.3), protected by App Check with App Attest.

Each message goes two ways at once:
- **Who and the mood, on the iPhone.** Where Apple Intelligence is on, Apple's on-device model (`.systemModel()` through Firebase AI Logic) picks which bandmate the message is for and its mood. With no signal, this still works: the bandmate replays their part with the new mood. Without Apple Intelligence, gemini-3.5-flash-lite reads the whole message in the cloud.
- **How the settings move, in the cloud.** gemini-3.5-flash-lite reads how much busier, higher, bouncier or louder. The Producer plans songs in the cloud only: the web app's fallback to Chrome's built-in model isn't in the iPhone app.

Every reply says which part ran where.

**Why it's split, in numbers** (the same 50 messages as above):
- Apple's model read the full request (member and settings) right 30 of 50 times, then 18 of 50 with a second prompt. That's too few, so the settings come from the cloud.
- Picking the member is what it does well. On the 43 messages the model decides (all but the 7 that start with "@name", whose bandmate code sets), it was right **41 of 43 with the first prompt and 43 of 43 with the second**.
- Across all 50 messages the first prompt got 46 of 50 members right, below the 48 we had set as the bar. Two of the 4 misses started with "@gus", where code sets the bandmate anyway. The other two started with a plain name or part ("gus play it like ...", "drums, it's an hour before ..."), which code doesn't match. The second prompt got 50 of 50. It was written and fixed before its own run, and we chose it for the app **after seeing both runs**.

## On Android

The Android app shows the same band and chat in a WebView. The app itself makes every AI call with the Firebase AI Logic Android SDK (`firebase-ai` 18.2.0 with `firebase-ai-ondevice` 16.0.0-beta08), protected by App Check with Play Integrity. The release APK needs a real phone with Android 8 or newer, because Play Integrity rejects emulators.

- **Read the message: on the phone first.** `InferenceMode.PREFER_ON_DEVICE` with the default on-device model option, and the `@Generable` `EditRequest` class constrains the answer on the phone and in the cloud. On a phone without Gemini Nano, `gemini-3.5-flash-lite` reads it in the cloud. Each reply says which, from the response's `inferenceSource`.
- **Arrange a song: in the cloud only,** with the same prompt and schema as the web. The web app's fallback to Chrome's built-in model isn't in the Android app.
- **Write and play the notes: code, on the phone.**

**What we ran it on.** Our test phone, a Pixel 8a with Android 17, has no on-device Gemini Nano. So on it every message is read in the cloud, and the header says "Using the cloud". We haven't run the app on a phone with Gemini Nano. On 2026-11-23:
- **Debug build:** 3 of 3 messages were answered in the cloud, in 2.8 s, 1.0 s and 1.6 s. The Producer planned a song in 11.9 s.
- **Release build, fresh install:** App Check used Play Integrity alone (no debug token, and the app wasn't installed from Google Play). 3 of 3 messages were answered, in 4.1 s, 1.6 s and 1.4 s. One more attempt in between got the model's "high demand" error. The chat said there was no reply, and the next try worked.

## How we measured it

`eval/edit-requests/` holds 50 messages written by a separate AI agent (claude-opus-5-5, recorded in `cases.json`), with the expected answer for each. It worked from a short spec (the four settings, the band and the labelling rules) and never saw the app's prompt or the word list. The mix:
- 20 plain edits ("@gus can you hit a bit harder"),
- 15 everyday scenes ("gus play it like a lazy sunday doing laundry"),
- 10 negations and complaints ("the bass is kinda drowning out the melody"),
- 5 for the whole band ("too many things going on at once, can everyone leave more room").

Each message has the expected member and, for each setting, one of: up, down, "leave it" or "either way". A message counts as right when the member is right and every expected up or down moved that way. The pass bars were set before the run.

| Measure | On this computer | Word list | Cloud (flash-lite) |
|---|---|---|---|
| Answered | 50/50 | 50/50 | 46/50 |
| Right member and direction | **43/50** | 14/50 | 46/50 |
| Everyday scenes | 11/15 | 0/15 | 12/15 |
| Settings moved that should have been left alone | 16/47 | 0/47 | 0/47 |
| Median time | 1.5 s | instant | 3.5 s |

The cloud got no answer for 4 messages: 3 calls hit the free tier's rate limit and 1 got a server error. Every answer it gave was right. On the 46 messages both answered, the cloud got 46 right and this computer 39 (everyday scenes: 12 and 8). The cloud's median time was measured right after the rate limit was hit: most of its answers come from a second pass run just after the first one hit the limit.

Apple's on-device model, called through the Firebase AI Logic iOS SDK with the same prompts, got 30 of 50 (it tended to move every setting the same way). A second try, with worked examples and rules for "not" and complaints set before the run, got 18 of 50. So on iPhone the settings are read in the cloud, and Apple's model only picks who and the mood (see [On iPhone](#on-iphone)).

The word list (`src/ai/keywords.ts`) was written before the messages existed. Raw answers and per-message results are in `eval/edit-requests/results/`. `npm test` (`test/facts.test.ts`) recomputes the results and message counts in this section from the saved raw answers and the message list, and fails if this README or [FACTS.md](FACTS.md) stops giving them. What we judged by eye isn't checked. FACTS.md lists each claim and its source.

To rerun:
1. `npm run dev`.
2. Open http://localhost:5419/eval/edit-requests/ in Chrome with the built-in model.
3. In the console, run `measure.run("only_on_device", "my-run")`.
4. Then run `node scripts/score-edits.ts my-run`.

The composer has its own tests (`test/compose.test.ts`). For every member, setting, level and seed, they check that the setting's measure moves the asked way and that the checker has nothing to fix.

### The Producer on this computer

When the cloud can't plan a song, or "This computer only" is on, the Producer asks Chrome's built-in model, with the same prompt and a tighter schema (`src/ai/producer-params.ts`). We checked that half alone, before shipping it, on 10 fixed cases set down in advance (`src/eval/producer-cases.ts`): the app's own loop and a changed one, five tempos each, with and without a request. All 10 were answered on the computer, the checker had nothing to fix in 10 of 10, and the median was 6.6 s. By eye, the plans are plainer than the cloud's: every one used 6 sections, most members play in most sections, and one ignored "end with just the drums". Raw answers are in `eval/producer-device/results/`. `npm test` recomputes these numbers (F12 in [FACTS.md](FACTS.md)). To rerun: open http://localhost:5419/eval/producer-device/ in Chrome with the built-in model, run `producerMeasure.run("my-run")` in the console, then `node scripts/score-producer.ts my-run`.

## What we'll tell you before you find it

- **The on-device model is eager.** It moved 16 of the 47 settings that should have been left alone (about a third), usually making a part busier. That's why each change is a chip you can tap to undo. A one-line prompt fix made it worse, so it isn't in.
- **On Android we've only seen the cloud path.** Our Pixel 8a has no on-device Gemini Nano, so the on-device half of the Android app is untested.
- **On-device needs Chrome on a desktop computer.** When the built-in model isn't downloaded yet, Jamigo starts the download when you press Play and shows its progress. Until it's ready, messages go to the cloud model, and the chat says so.
- **A reload with no signal works after one visit online, in Chrome.** The service worker keeps the app's files from that visit. The band answers offline only once Chrome's built-in model is downloaded.
- **In Auto, the Producer needs the internet.** Offline, the band keeps answering, and the song button says why it's off. Online, if the cloud can't plan the song and Chrome's built-in model is ready, that model plans it instead, and its plans are plainer. The request still goes to the cloud first, unless "This computer only" is on.
- **With no signal, the phones do less than Chrome.** On a computer, Chrome's built-in model reads every message offline. On Android phones without Gemini Nano (like our Pixel 8a), messages are read in the cloud, so with no signal the band can't take a new request. On iPhone with Apple Intelligence on, Apple's model still picks who and the mood offline; the settings don't change until you send the message again with a signal. Without Apple Intelligence, the iPhone app reads messages in the cloud, so with no signal it can't take a new request either.
- One key and one loop length per session. The cloud model's free tier allows 15 requests a minute.

## Run it

The iPhone app: `npm run build:ios` builds the web UI for the iPhone (`vite.ios.config.ts`, into `ios/BandChat/Web`; the hero drops its offline line), then `cd ios && xcodegen generate` and open `ios/BandChat.xcodeproj` in Xcode 26. It needs the Firebase config for `com.kaungzinhein.bandchat` in `ios/BandChat/Config/GoogleService-Info.plist` and, on the Simulator, a registered App Check debug token (`BANDCHAT_APPCHECK_DEBUG_TOKEN`). Apple's on-device model needs Apple Intelligence turned on.

The Android app: `cd android && ./gradlew :app:assembleDebug` builds the web UI for Android (`vite.android.config.ts`, into `android/app/src/main/assets/web`) and the app. Install it with `adb install -r app/build/outputs/apk/debug/app-debug.apk`. A debug build uses the App Check debug provider: register the token it prints in logcat. A release build (`android/scripts/build-release.sh`) uses Play Integrity and needs the release signing key.

### The web app

1. `npm install`
2. Set up App Check on localhost:
   - register a debug token for the web app: `npx firebase-tools appcheck:debugtokens:create <uuid> --app <web app id> --no-save-local --project <project id>`,
   - put it in `.env.local` (ignored by git) as `VITE_APPCHECK_DEBUG_TOKEN=<uuid>`. See `.env.example`.
3. `npm run dev`, then open http://localhost:5419 in Chrome 148 or newer on a desktop computer (Windows, macOS 13 or newer, Linux or a Chromebook Plus). No flag is needed. The first download of the built-in model needs about 22 GB of free disk.

Checks: `npm test`, `npm run typecheck`. Build: `npm run build`. The hosted build reads `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`.

## Credits

Bass, keys and melody samples: FluidR3 GM by Frank Wen, rendered by the midi-js-soundfonts project, CC BY 3.0 (`public/samples/CREDITS.md`). Drums are synthesized with Tone.js.

## Licence

Apache-2.0
