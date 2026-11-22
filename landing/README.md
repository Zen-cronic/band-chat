# Band Chat landing page

A static page (HTML, CSS and about 3 KB of script) that introduces Band Chat and links to the app.

- `src/` holds the page, the privacy page, the styles and the script.
- `build.mjs` fills in the band members and the Producer from the app's own SVGs (`../src/ui/characters.ts`), and every step grid from the app's composer (`../src/music/compose.ts`) for the messages shown. The output goes to `public/`.
- `fonts/` holds the app's two typefaces, Baloo 2 and Figtree (SIL Open Font License, copies included).

## Build and preview

```bash
node landing/build.mjs
python3 -m http.server 5421 -d landing/public
```

Node 22.18 or newer (the build imports the app's TypeScript directly).

## Links to replace

`build.mjs` sets two links at the top:

- `APP_URL`, where "Try it" goes. It points at the app's preview channel until the app is live. Set `BANDCHAT_APP_URL` or edit the default.
- `REPO_URL`, for the source code and the test files. Set `BANDCHAT_REPO_URL` or edit the default.

## Hosting

The page has its own Firebase Hosting config in this folder (`landing/firebase.json` and `landing/.firebaserc`), so the app's `firebase.json` and its deploy commands are unchanged. It serves the page from a second Hosting site, `bandchat-landing`, in the same project. The build runs before each deploy.

1. Create the site once: `npx firebase-tools hosting:sites:create bandchat-landing --project bandchat-hybrid-2026`.
2. Preview: `npx firebase-tools hosting:channel:deploy preview --expires 30d --config landing/firebase.json --project bandchat-hybrid-2026`.
3. Live: `npx firebase-tools deploy --only hosting --config landing/firebase.json --project bandchat-hybrid-2026`.
