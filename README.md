# Jamigo

A music app where you text an AI band what to play, on the web, Android and iPhone. They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song.

**Watch the demo (1:52):** https://youtu.be/wvonmd7WSOo

**Try it:** https://bandchat-hybrid-2026.web.app/app/ in Chrome on a desktop computer, no sign-in. On phones: the [iPhone beta on TestFlight](https://testflight.apple.com/join/y7rdFh66) and the [Android APK](https://github.com/Zen-cronic/jamigo/releases/tag/v1.0.0-android) (a real phone). About Jamigo: https://bandchat-hybrid-2026.web.app/

For anyone who makes music without a band. Gus (drums), Nell (bass), Otis (keys) and Wren (melody) loop a two-bar groove. Message one in plain words, "@gus bouncier" or "@otis like a rainy walk to school", and they play the change from the next bar. Firebase AI Logic reads each message on your device first, and the app's own code writes every note. Online, the Producer turns your loop into a whole song you can download as a MIDI file.

Change the band's key or make the loop 1, 2 or 4 bars while it plays, and download the loop or the song as a WAV file made on your device from the same samples, even offline.

**43 of 50 messages read right on this computer.** Chrome's built-in model, through Firebase AI Logic, turned 43 of 50 everyday band messages into the right band member and the right musical directions. All 50 were answered on the device, with a median of 1.5 s. On the same messages a word list scored 14 of 50, and the cloud model (gemini-3.5-flash-lite) scored 46 of 50: all 46 of its answers were right, and the other 4 calls failed (3 on the free tier's rate limit, 1 on a server error). A separate AI agent (claude-opus-5-5) wrote the 50 messages and their expected answers without seeing the app's prompt. [How we measured it](#how-we-measured-it).

## Where each job runs

| Platform | Read a message | Arrange a song | Every reply says |
|---|---|---|---|
| Web (Chrome on a computer) | On the computer first (`PREFER_ON_DEVICE`), the cloud if Chrome's model is missing or fails | In the cloud first, Chrome's built-in model (`ONLY_ON_DEVICE`) if the cloud fails | "On this computer" or "In the cloud" |
| Android | On the phone first (`PREFER_ON_DEVICE`) where it has Gemini Nano. Our Pixel 8a has none, so the cloud | In the cloud | Where it ran |
| iPhone | Apple's on-device model picks who and the mood. The cloud reads how the settings move | In the cloud | Which part ran where |

"This computer only" (in More, under "Where replies run") keeps every message and the song plan on the computer.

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

The model on your computer decides **who** a message is for and **which way** four settings move. Code writes every note.

| Step | Where it runs | What it does |
|---|---|---|
| Read the message | **On this computer**: Chrome's built-in model through Firebase AI Logic hybrid inference (`PREFER_ON_DEVICE`, or `ONLY_ON_DEVICE` with "This computer only"), held to a JSON schema (`responseConstraint`). Without it, `gemini-3.5-flash-lite` in the cloud | The member, four settings (density, register, swing, brightness, each from -2 to 2) and a mood |
| Write the notes | Code (`src/music/compose.ts`) | Moves each setting's own measure the asked way: notes per bar, average pitch, share of notes off the beat, how hard notes are played. A seed from the message makes "Another take" sound different |
| Check | Code (`src/music/validator.ts`) | Key, range, grid, notes per step and clashes on the beat |
| Arrange a song | **In the cloud first**: a plain Firebase AI Logic call to the Gemini Developer API, model name from Remote Config (`bandchat_producer_model`, default `gemini-3.5-flash-lite`). On a rate limit that waiting doesn't clear, a server error, no connection or no answer in 25 s, and if Chrome's model is ready, `planSong` (`src/ai/producer-params.ts`) asks it with `ONLY_ON_DEVICE`. An App Check refusal never falls back | 3 to 6 sections: who plays, the energy, drum fills. Code keeps the key, the tempo and a length of 45 to 120 seconds |
| Sound | Code | Tone.js with bundled samples. No AI makes audio |
| Change the key or length | Code (`src/music/transform.ts`) | From the next bar. Each note keeps its place in the scale in the new key, and the checker runs again. A longer loop repeats the part, a shorter one keeps its first bars |
| Keep it | Code (`src/music/midi.ts`, `src/music/render.ts`) | A standard MIDI file of the song or the loop, and a WAV file made on the device from the same samples, with no network needed once the sounds have loaded. The WAV's name gives the key and tempo |

Each reply shows what was heard as chips ("Busier", "Mood: calm"). Tap one to take that change back out. Code writes the reply line from the chips, so it never claims a change the notes don't make. Each reply also says where it ran, from the SDK's `inferenceSource`: "On this computer, Gemini Nano in Chrome, 1.5 s" or "In the cloud, gemini-3.5-flash-lite, 1.6 s". The 43/50 was measured on Chrome's default Gemini Nano with no flags turned on. In Auto, if this computer's model fails on a message while online, the cloud reads it once and the reply says so.

Pressing Play starts Chrome's model in the background, so the first message after a pause comes back sooner: 6.1 s and 8.4 s instead of 9.4 s and 11.9 s when sent 4 s after Play, on the same Mac. Once it's running, replies take about 1.5 s.

**Why each step runs where it does.** Messages go to the device first because it's free, works offline in Chrome and has no usage limit. Speed isn't the reason: this computer's median was 1.5 s, and the cloud's 3.5 s was measured right after the free tier's rate limit was hit; before the limit, the cloud's first 17 answers had a median of 0.9 s. The cloud is more accurate (on the 46 messages both answered: cloud 46, this computer 39), and sending every message there (`PREFER_IN_CLOUD`) would get 7 more of those 46 right but lose offline use. The undo chips are why the device stays the default. Songs go to the cloud first because the Producer needs the whole band at once and a longer plan. Chrome's built-in model is the fallback: **10 of 10 test plans needed no fix from the checker, median 6.6 s** ([how](#the-producer-on-this-computer)), but its plans are plainer.

**Why code writes the notes:** an earlier version asked the on-device model to write them. It mostly copied the old part, repeated it, or wrote a plain scale. Choosing a direction is a job the model does well. Writing the music is a job code does reliably.

### Firebase products used

| Product | Job |
|---|---|
| Firebase App Check | Only Jamigo can call the cloud models: reCAPTCHA Enterprise on the web, Play Integrity on Android, App Attest on iPhone, enforced for Firebase AI Logic |
| Firebase AI Logic (hybrid inference, web) | Reads every message on the device, with the cloud as the fallback. Starts Chrome's model download on the first Play (`initializeDeviceModel`). Arranges songs in the cloud, with Chrome's built-in model when the cloud can't |
| Firebase AI Logic (Android SDK, hybrid) | `PREFER_ON_DEVICE` for messages, the cloud for songs. The on-device half is untested on a phone: our Pixel 8a has no Gemini Nano |
| Firebase AI Logic (iOS SDK) | Apple's on-device model (`.systemModel()`) picks who and the mood on the phone. gemini-3.5-flash-lite reads the settings and arranges songs in the cloud |
| Firebase Remote Config | Both cloud model names (web, Android and iPhone) and the web app's feature switches, changeable without a release |
| Firebase Performance Monitoring | Web app only. One trace per reply and per song plan, tagged with where it ran, so the on-device half shows too. No message text is attached (`src/ai/trace.ts`) |
| AI monitoring (Firebase console) | Requests, latency and errors for the cloud half |
| Firebase Hosting | Serves the About page and the app at /app/. A service worker keeps the app's files, so a reload with no signal still opens it in Chrome (`src/sw/offline.ts`) |

Not used, on purpose: Authentication and Firestore (no accounts, no database), Cloud Storage and Analytics. Nor gemini-4-hydrogen: its free tier allows about 20 requests a day per project, too few for a band that answers every message, and the code refuses any hydrogen model name.

## Security

- **App Check is enforced for Firebase AI Logic on every platform:** reCAPTCHA Enterprise on the web, Play Integrity in the Android release build, App Attest in the iPhone release build. Debug tokens are only for local builds, and none is in the repository.
- **Every web build checks itself for a debug token.** `npm run build`, `npm run build:ios` and the Android app's web build fail, and delete what they built, if it carries one. Firebase Hosting runs the same check before a deploy (`scripts/check-no-debug-token.ts`, tested in `test/release-guard.test.ts`).
- **Model names come from Remote Config** and are checked before use: never a hydrogen model, and only Gemini model names on the web and iPhone.
- **Cloud calls are paced** under the free tier (at most 12 a minute from one tab), and a rate-limit answer is waited out.
- **What leaves the device.** No accounts and no database. A message leaves your computer only when the cloud reads it, and the reply then says "In the cloud". "Make it a song" sends the band's notes and your request to the cloud. With "This computer only", nothing is sent. AI monitoring keeps cloud requests and answers in the project's Cloud Logging for up to 30 days.
- Not done yet: one-time App Check tokens (replay protection) and an API key limited to Jamigo's own addresses.

## On iPhone

The iPhone app shows the same band and chat in a web view. The app makes the AI calls with the Firebase AI Logic iOS SDK (`firebase-ios-sdk` 12.19.3), protected by App Check with App Attest. Each message goes two ways at once:
- **Who and the mood, on the iPhone.** Where Apple Intelligence is on, Apple's on-device model picks the bandmate and the mood on the phone, offline too. Without Apple Intelligence, gemini-3.5-flash-lite reads the whole message in the cloud.
- **How the settings move, in the cloud.** gemini-3.5-flash-lite reads how much busier, higher, bouncier or louder. Songs are planned in the cloud only.

**Why it's split, in numbers** (the same 50 messages as above):
- Apple's model read the full request (member and settings) right 30 of 50 times, then 18 of 50 with a second prompt. That's too few, so the settings come from the cloud.
- Picking the member is what it does well. On the 43 messages the model decides (all but the 7 that start with "@name", whose bandmate code sets), it was right **41 of 43 with the first prompt and 43 of 43 with the second**.
- Across all 50 messages the first prompt got 46 of 50 members right, below the 48 we had set as the bar. Two of the 4 misses started with "@gus", where code sets the bandmate anyway. The other two started with a plain name or part ("gus play it like ...", "drums, it's an hour before ..."), which code doesn't match. The second prompt got 50 of 50. It was written and fixed before its own run, and we chose it for the app **after seeing both runs**.

## On Android

The Android app shows the same band and chat in a WebView. The app makes every AI call with the Firebase AI Logic Android SDK (`firebase-ai` 18.2.0 with `firebase-ai-ondevice` 16.0.0-beta08), protected by App Check with Play Integrity, so the release APK needs a real phone with Android 8 or newer.

- **Read the message: on the phone first,** with `InferenceMode.PREFER_ON_DEVICE` and a `@Generable` `EditRequest` schema. Without Gemini Nano, `gemini-3.5-flash-lite` reads it in the cloud. Each reply says which.
- **Arrange a song: in the cloud only,** with the same prompt and schema as the web.

Our test phone, a Pixel 8a with Android 17, has no Gemini Nano, so every message there is read in the cloud. On 2026-11-23 a release build on a fresh install, with Play Integrity alone, answered 3 of 3 messages (4.1 s, 1.6 s and 1.4 s).

## How we measured it

`eval/edit-requests/` holds 50 messages written by a separate AI agent (claude-opus-5-5, recorded in `cases.json`), with the expected answer for each. It worked from a short spec (the four settings, the band and the labelling rules) and never saw the app's prompt or the word list. The mix:
- 20 plain edits ("@gus can you hit a bit harder"),
- 15 everyday scenes ("gus play it like a lazy sunday doing laundry"),
- 10 negations and complaints ("the bass is kinda drowning out the melody"),
- 5 for the whole band ("too many things going on at once, can everyone leave more room").

A message counts as right when the member is right and every expected up or down moved that way. The pass bars were set before the run.

| Measure | On this computer | Word list | Cloud (flash-lite) |
|---|---|---|---|
| Answered | 50/50 | 50/50 | 46/50 |
| Right member and direction | **43/50** | 14/50 | 46/50 |
| Everyday scenes | 11/15 | 0/15 | 12/15 |
| Settings moved that should have been left alone | 16/47 | 0/47 | 0/47 |
| Median time | 1.5 s | instant | 3.5 s |

The cloud got no answer for 4 messages: 3 calls hit the free tier's rate limit and 1 got a server error. Every answer it gave was right. On the 46 messages both answered, the cloud got 46 right and this computer 39 (everyday scenes: 12 and 8).

Apple's on-device model, called through the Firebase AI Logic iOS SDK with the same prompts, got 30 of 50 (it tended to move every setting the same way). A second try, with worked examples and rules for "not" and complaints set before the run, got 18 of 50. So on iPhone the settings are read in the cloud, and Apple's model picks who and the mood (see [On iPhone](#on-iphone)).

The word list (`src/ai/keywords.ts`) was written before the messages existed. Raw answers are in `eval/edit-requests/results/`. `npm test` recomputes every number in this section from them and fails if this README or [FACTS.md](FACTS.md) stops giving them. To rerun: `npm run dev`, open http://localhost:5419/eval/edit-requests/ in Chrome with the built-in model, run `measure.run("only_on_device", "my-run")` in the console, then `node scripts/score-edits.ts my-run`.

### The Producer on this computer

When the cloud can't plan a song, or "This computer only" is on, the Producer asks Chrome's built-in model with the same prompt and a tighter schema (`src/ai/producer-params.ts`). We checked it before shipping on 10 fixed cases set down in advance (`src/eval/producer-cases.ts`). All 10 were answered on the computer, the checker had nothing to fix in 10 of 10, and the median was 6.6 s. By eye, the plans are plainer than the cloud's: every one used 6 sections, most members play in most sections, and one ignored "end with just the drums". Raw answers are in `eval/producer-device/results/`.

## Limits

- **The on-device model is eager.** It moved 16 of the 47 settings that should have been left alone (about a third), usually making a part busier. That's why each change is a chip you can tap to undo. A one-line prompt fix made it worse, so it isn't in.
- **On-device needs Chrome on a desktop computer.** Until the built-in model is downloaded (Jamigo starts the download when you press Play), messages go to the cloud, and the chat says so. A reload with no signal works after one visit online.
- **On Android we've only seen the cloud path.** Our Pixel 8a has no Gemini Nano, so the Android on-device half is untested, and with no signal it can't take a new request.
- **On iPhone with no signal,** Apple's model still picks who and the mood, but the settings don't change until you send again with a signal.
- **In Auto, the Producer needs the internet.** Offline, the band keeps answering and the song button says why it's off.
- The cloud model's free tier allows 15 requests a minute.

## Run it

The web app:
1. `npm install`
2. Register an App Check debug token for localhost (`npx firebase-tools appcheck:debugtokens:create <uuid> --app <web app id> --no-save-local --project <project id>`) and put it in `.env.local` as `VITE_APPCHECK_DEBUG_TOKEN=<uuid>` (see `.env.example`).
3. `npm run dev`, then open http://localhost:5419 in Chrome 148 or newer on a desktop computer. No flag is needed. The first download of the built-in model needs about 22 GB of free disk.

Checks: `npm test`, `npm run typecheck`. Build: `npm run build` (reads `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`).

The iPhone app: `npm run build:ios`, then `cd ios && xcodegen generate` and open `ios/BandChat.xcodeproj` in Xcode 26. It needs `ios/BandChat/Config/GoogleService-Info.plist` and, on the Simulator, a registered App Check debug token (`BANDCHAT_APPCHECK_DEBUG_TOKEN`).

The Android app: `cd android && ./gradlew :app:assembleDebug`, then `adb install -r app/build/outputs/apk/debug/app-debug.apk` and register the debug token it prints in logcat. A release build (`android/scripts/build-release.sh`) uses Play Integrity and needs the release signing key.

## Credits

Bass, keys and melody samples: FluidR3 GM by Frank Wen, rendered by the midi-js-soundfonts project, CC BY 3.0 (`public/samples/CREDITS.md`). Drums are synthesized with Tone.js.

## Licence

Apache-2.0
