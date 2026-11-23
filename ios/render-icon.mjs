// Renders the iPhone app icon (1024x1024, opaque) from icon.html. Usage: node ios/render-icon.mjs
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
await p.goto(pathToFileURL("ios/icon.html").href);
await p.screenshot({ path: "ios/BandChat/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png", omitBackground: false });
await b.close();
