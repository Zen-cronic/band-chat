import type { FirebaseOptions } from "firebase/app";

// A Firebase web config is public by design. App Check (and never a committed debug token) protects the backend.
// "bandchat" is the app's own project. "shared" is the earlier development project, kept until the switch.
const CONFIGS: Record<"bandchat" | "shared", FirebaseOptions> = {
  bandchat: {
    apiKey: "AIzaSyB7ErMurERUiRBk29RdN8tyPWnhufjwVn4",
    authDomain: "bandchat-hybrid-2026.firebaseapp.com",
    projectId: "bandchat-hybrid-2026",
    storageBucket: "bandchat-hybrid-2026.firebasestorage.app",
    messagingSenderId: "713145698985",
    appId: "1:713145698985:web:e872abb2b44b33e391f7b8",
  },
  shared: {
    apiKey: "AIzaSyBmTtiZweDV2fqj1UdxV0rrXslgR2MwFC4",
    authDomain: "build-hybrid-ai-2026.firebaseapp.com",
    projectId: "build-hybrid-ai-2026",
    storageBucket: "build-hybrid-ai-2026.firebasestorage.app",
    messagingSenderId: "236684741055",
    appId: "1:236684741055:web:a1d9f1489410f34c67790a",
  },
};

// The hosted build always uses the app's own project. Local development picks with VITE_FIREBASE_TARGET.
const target = import.meta.env.PROD || import.meta.env.VITE_FIREBASE_TARGET === "bandchat" ? "bandchat" : "shared";
export const firebaseConfig: FirebaseOptions = CONFIGS[target];

// reCAPTCHA Enterprise site key registered for this web app (public, like the config above).
export const recaptchaSiteKey: string | undefined =
  import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY || (target === "bandchat" ? "6Ld1iSwuAAAAACBQ1_TSn_syR53uVjR946_OlLYx" : undefined);
