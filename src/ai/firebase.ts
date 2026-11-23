import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, GoogleAIBackend } from "firebase/ai";
import { firebaseConfig, recaptchaSiteKey } from "./firebase-config.ts";

// On localhost App Check uses a registered debug token from .env.local (ignored by git).
// With `true`, the SDK prints a fresh token to the console to register instead.
if (import.meta.env.DEV) {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
}

export const app = initializeApp(firebaseConfig);

// A hosted build needs a reCAPTCHA Enterprise site key registered for this web app. Without one, App Check
// isn't started: the band still answers on this computer, and cloud calls fail with a plain message.
const siteKey = recaptchaSiteKey;
// Inside the phone apps the app makes the cloud calls with its own App Check (App Attest), so the page doesn't.
const inApp = import.meta.env.VITE_PLATFORM === "ios" || import.meta.env.VITE_PLATFORM === "android";
export const appCheck =
  !inApp && (import.meta.env.DEV || siteKey)
    ? initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(siteKey || "localhost-uses-a-debug-token"),
        isTokenAutoRefreshEnabled: true,
      })
    : undefined;

export const ai = getAI(app, { backend: new GoogleAIBackend() });
