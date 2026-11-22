# Band Chat (web prototype)

Text your tiny band what to play, even with no signal.

Your band is a group chat. Gus (drums), Nell (bass), Otis (keys) and Wren (melody) each play a looping part. Message one of them ("@nell walk around more") and they answer in the chat with a new part, which the band plays from the next bar. The replies are written by Chrome's built-in model on your own computer, through Firebase AI Logic hybrid inference, so the jam keeps working offline. Code checks every part before it plays, and the chat shows when it fixed or refused something. When you're online, the Producer turns your loop into a whole song.

## How it works

| Step | Where it runs | What it does |
|---|---|---|
| A band member rewrites a part | **On this computer**: Gemini Nano in Chrome via the Prompt API, called through Firebase AI Logic (`InferenceMode.PREFER_ON_DEVICE`, or `ONLY_ON_DEVICE` with "This computer only"). Falls back to `gemini-3.5-flash-lite` in the cloud when the built-in model isn't there | Writes a part as JSON constrained by a response schema (`responseConstraint`) |
| The checker | In code, in the browser | Checks the grid, the key, each instrument's range, notes per step, clashes on the beat and how busy the part is. Fixes what it can, logs each fix, and keeps the old part when too much would have to change |
| The Producer arranges a song | **In the cloud**: Firebase AI Logic, Gemini Developer API, model name from Remote Config (`bandchat_producer_model`, default `gemini-3.5-flash-lite`) | Plans 3 to 6 sections, who plays in each, energy and drum fills. Code keeps the band's key and tempo and a length of 45 to 120 seconds |
| Sound | In code, in the browser | Tone.js: bundled FluidR3 GM samples for bass, keys and melody, drums synthesized in code. No AI makes audio |

Each reply in the chat says where it ran ("On this computer, Gemini Nano in Chrome, 3.8 s" or "In the cloud, gemini-3.5-flash-lite, 1.2 s"), read from the SDK's `inferenceSource`.

## Run it

1. `npm install`
2. App Check on localhost: create a UUID, register it as a debug token for the web app
   (`npx firebase-tools appcheck:debugtokens:create <uuid> --app <web app id> --no-save-local --project <project id>`),
   then put it in `.env.local` (ignored by git): `VITE_APPCHECK_DEBUG_TOKEN=<uuid>`. See `.env.example`.
3. `npm run dev` and open http://localhost:5419 in Chrome on desktop (139 or newer) with the built-in model available.
   Without it, replies come from the cloud model and the chat says so.

Checks: `npm test` (the checker), `npm run typecheck`, `node scripts/smoke-engine.mjs` (all four loops on one clock; needs the dev server).

## Credits

Bass, keys and melody samples: FluidR3 GM by Frank Wen, rendered by the midi-js-soundfonts project, CC BY 3.0 (`public/samples/CREDITS.md`). Drums are synthesized with Tone.js.

## Licence

Apache-2.0
