// Android entry: the web app, plus a MIDI download that goes to the Android share sheet
// (a WebView can't save a blob: link itself).
import { call, hasBridge } from "./bridge.ts";
import "../main.ts";
import "./android.css";

const click = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
  if (!hasBridge() || !this.download || !this.href.startsWith("blob:")) return click.call(this);
  const name = this.download;
  void fetch(this.href)
    .then((r) => r.arrayBuffer())
    .then((buf) => {
      let bin = "";
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return call("share", { name, base64: btoa(bin), mime: "audio/midi" });
    })
    .catch((e) => console.warn("share failed", e));
};

document.documentElement.classList.add("android");