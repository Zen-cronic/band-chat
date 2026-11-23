# Band Chat landing page

A static page (HTML, CSS and about 3 KB of script) that introduces Band Chat and links to the app.

- `src/` holds the page, the privacy page, the styles and the script.
- `build.mjs` fills in the band members and the Producer from the app's own SVGs (`../src/ui/characters.ts`), and every step grid from the app's composer (`../src/music/compose.ts`) for the messages shown. The output goes to `public/`.
- `fonts/` holds the app's two typefaces, Baloo 2 and Figtree (SIL Open Font License, copies included).

## Where it lives

The page is served at `/about` on the same Hosting site as the app (`/about/privacy` for the privacy details). The app stays at `/`. `npm run build` builds the app into `dist/` and then this page into `dist/about/`, so the app's own deploy and preview-channel commands ship both.

Every link between the page and the app is a path (`/` for "Try it", `/about/...` for the page's own files), so the site works unchanged on any domain. `build.mjs` keeps the few settings at the top:

- `BASE` (`/about/`): where the page lives.
- `APP_URL` (`/`): where "Try it" goes.
- `SITE_URL`: the one absolute address, used for the page's canonical link. Change it when a custom domain is added.
- `REPO_URL`: the source code and the test files.

## Build and preview

```bash
node landing/build.mjs                  # writes landing/public/about/
python3 -m http.server 5421 -d landing/public
# open http://127.0.0.1:5421/about/
```

Node 22.18 or newer (the build imports the app's TypeScript directly). The full site: `npm run build`, then `npx vite preview` or a Hosting preview channel.

## Adding a custom domain

1. Firebase console, project `bandchat-hybrid-2026`: **Hosting**, then **Add custom domain**. Enter the domain (and `www` if wanted, with a redirect to the main one).
2. At the domain's DNS provider, add the records the console shows: a **TXT** record with the verification value (keep it in place, it renews the SSL certificate) and **A** records for `@` and `www` pointing to `199.36.158.100`. Remove any other A, AAAA or CNAME records for those names. The status turns to **Connected** once DNS has spread and the certificate is issued (minutes to 24 hours).
3. Google Cloud console, same project: **Security**, **reCAPTCHA**, open the key `6Ld1iSwuAAAAACBQ1_TSn_syR53uVjR946_OlLYx`, and add the new domain (and `www`) to its allowed domains. Without this, App Check fails on the new domain and the cloud replies and songs stop working there.
4. Set `SITE_URL` in `landing/build.mjs` to the new address, rebuild and deploy. Nothing else in the page needs to change.
5. Check from a signed-out browser: the app at `/` answers a message, and `/about` loads.
