// Dev server only (main.ts imports this behind import.meta.env.DEV, so builds leave it out).
// Renders replies through the app's own render functions without a model call: code still writes
// and checks the notes, only the model's reading is supplied by hand. Used for screenshots.

import type { Band, DirectResult, ProducerResult } from "../band.ts";
import type { OnDeviceStatus } from "../ai/jam.ts";
import type { EditRequest } from "../ai/intent-prompt.ts";
import { NO_EDIT } from "../music/compose.ts";
import { replyFor } from "../chat-words.ts";
import { checkArrangement } from "../music/validator.ts";
import { LOOP_BARS } from "../music/seed.ts";
import type { Instrument } from "../music/theory.ts";

interface Hooks {
  band: Band;
  myMessage(text: string): void;
  markStep(text: string): void;
  directReply(r: DirectResult): void;
  producerReply(r: ProducerResult): void;
  think(who: Instrument | "producer"): void;
  typing(who: Instrument | "producer"): void;
  wake(): void;
  setStatus(s?: OnDeviceStatus): Promise<void>;
}

const MODELS = { on_device: "Gemini Nano in Chrome", in_cloud: "gemini-3.5-flash-lite" } as const;

export function install(hooks: Hooks) {
  const { band } = hooks;
  const dev = {
    reply(text: string, who: Instrument, edit: Partial<EditRequest>, source: "on_device" | "in_cloud" = "in_cloud", ms = 1500) {
      hooks.myMessage(text);
      hooks.markStep(text);
      const full: EditRequest = { ...NO_EDIT, member: who, reply: "", ...edit };
      const changes = band.apply(full, [who], text, 1);
      hooks.directReply({ message: text, edit: full, reply: replyFor(full), changes, take: 1, answer: { raw: "", source, model: MODELS[source], ms } });
    },
    // `where` sets where the plan says it ran, for example a plan from this computer after the cloud couldn't plan it.
    song(text = "@producer make it a song", ms = 1600, where: Partial<ProducerResult> = {}) {
      hooks.myMessage(text);
      hooks.markStep(text);
      const raw = JSON.stringify({
        title: "Rainy walk to school",
        key: "D minor",
        tempo: band.tempo,
        reply: "Soft keys first, the whole band in the middle, then drums and bass to walk you home.",
        sections: [
          { name: "intro", bars: 4, instruments: ["keys"], energy: "low", fill: false },
          { name: "verse", bars: 8, instruments: ["drums", "bass", "keys"], energy: "medium", fill: false },
          { name: "chorus", bars: 8, instruments: ["drums", "bass", "keys", "lead"], energy: "high", fill: true },
          { name: "verse", bars: 4, instruments: ["drums", "bass", "lead"], energy: "medium", fill: false },
          { name: "outro", bars: 4, instruments: ["drums", "bass"], energy: "low", fill: false },
        ],
      });
      const check = checkArrangement(raw, { key: band.key, tempo: band.tempo, loopBars: LOOP_BARS });
      hooks.producerReply({ check, model: MODELS.in_cloud, ms, ...where });
    },
    error(text: string, why: string, named?: Instrument | "everyone") {
      hooks.myMessage(text);
      hooks.directReply({ message: text, reply: "", changes: [], take: 1, error: why, named });
    },
    think: hooks.think,
    typing: hooks.typing,
    wake: hooks.wake,
    setStatus: hooks.setStatus,
  };
  (window as unknown as { bandDev: typeof dev }).bandDev = dev;
}
