// Four felt-toy band members and the Producer. The band shares one trait: the same loud headphones.
// Faces have four states, set by a class on the wrapper: st-idle, st-sleep (before Play), st-think
// (while the model reads a message) and st-happy (just answered). Elements carry the states they show in.

import type { Instrument } from "../music/theory.ts";

interface Look {
  fill: string;
  face: string; // eyes and mouth colour
  ears: string;
  prop: string; // what they hold on the stage
}

const LOOKS: Record<Instrument, Look> = {
  drums: {
    fill: "var(--felt-charcoal)",
    face: "var(--surface)",
    ears: `<circle cx="34" cy="40" r="13" class="c-body"/><circle cx="86" cy="40" r="13" class="c-body"/>
           <circle cx="34" cy="40" r="6" class="c-inner"/><circle cx="86" cy="40" r="6" class="c-inner"/>`,
    // A snare in front, and two sticks that tap the tempo.
    prop: `<g class="sticks">
             <path d="M40 126 L22 98" class="c-stick"/><circle cx="22" cy="98" r="4" class="c-tip"/>
             <path d="M80 126 L98 98" class="c-stick"/><circle cx="98" cy="98" r="4" class="c-tip"/>
           </g>
           <rect x="34" y="128" width="52" height="22" rx="7" class="c-drum"/>
           <ellipse cx="60" cy="129" rx="26" ry="5" class="c-drum-top"/>
           <path d="M40 136 L48 148 M56 136 L64 148 M72 136 L80 148" class="c-lace"/>`,
  },
  bass: {
    fill: "var(--surface)",
    face: "var(--ink)",
    ears: `<path d="M28 52 L34 16 L58 38 Z" class="c-body"/><path d="M92 52 L86 16 L62 38 Z" class="c-body"/>`,
    prop: `<path d="M80 128 L108 92" class="c-neck"/><rect x="103" y="82" width="10" height="14" rx="3" class="c-head"/>
           <path d="M64 120 C56 120 54 132 60 136 C54 142 58 152 70 152 C82 152 92 146 90 136 C96 130 92 120 82 122 C76 118 70 118 64 120 Z" class="c-bass"/>
           <circle cx="74" cy="134" r="3.5" class="c-hole"/>`,
  },
  keys: {
    fill: "var(--felt-grey)",
    face: "var(--ink)",
    ears: `<g class="ears-flop"><ellipse cx="45" cy="24" rx="9" ry="24" class="c-body"/><ellipse cx="75" cy="24" rx="9" ry="24" class="c-body"/>
           <ellipse cx="45" cy="26" rx="4" ry="15" class="c-inner"/><ellipse cx="75" cy="26" rx="4" ry="15" class="c-inner"/></g>`,
    prop: `<rect x="22" y="128" width="76" height="22" rx="5" class="c-keys"/>
           <path d="M33 128 V150 M44 128 V150 M55 128 V150 M66 128 V150 M77 128 V150 M88 128 V150" class="c-lace"/>
           <rect x="30" y="128" width="6" height="12" rx="1.5" class="c-black"/><rect x="41" y="128" width="6" height="12" rx="1.5" class="c-black"/>
           <rect x="63" y="128" width="6" height="12" rx="1.5" class="c-black"/><rect x="74" y="128" width="6" height="12" rx="1.5" class="c-black"/>
           <rect x="85" y="128" width="6" height="12" rx="1.5" class="c-black"/>`,
  },
  lead: {
    fill: "var(--ink)",
    face: "var(--surface)",
    ears: `<path d="M52 36 C52 22 58 16 62 12 C62 22 66 26 70 34 Z" class="c-body"/>`,
    prop: `<path d="M100 152 V112" class="c-neck"/><path d="M90 152 H110" class="c-neck"/>
           <rect x="93" y="94" width="14" height="20" rx="7" class="c-mic"/>`,
  },
};

function face(instrument: Instrument, look: Look): string {
  const f = look.face;
  const eyes = `
    <g data-s="idle happy"><circle cx="47" cy="64" r="4.5" fill="${f}"/><circle cx="73" cy="64" r="4.5" fill="${f}"/></g>
    <g data-s="think"><circle cx="50" cy="60" r="4.5" fill="${f}"/><circle cx="76" cy="60" r="4.5" fill="${f}"/>
      <path d="M68 50 Q74 46 80 49" fill="none" stroke="${f}" stroke-width="3" stroke-linecap="round"/></g>
    <g data-s="sleep" fill="none" stroke="${f}" stroke-width="3" stroke-linecap="round"><path d="M42 65 Q47 69 52 65"/><path d="M68 65 Q73 69 78 65"/></g>`;
  const mouth =
    instrument === "lead"
      ? `<path data-s="idle sleep" d="M52 74 L68 74 L60 86 Z" class="c-signal"/>
         <path data-s="think" d="M54 75 L66 75 L60 83 Z" class="c-signal"/>
         <g data-s="happy"><path d="M51 72 L69 72 L60 78 Z" class="c-signal"/><path d="M53 81 L67 81 L60 90 Z" class="c-signal"/></g>`
      : `<path data-s="idle" d="M54 78 Q60 84 66 78" fill="none" stroke="${f}" stroke-width="3" stroke-linecap="round"/>
         <circle data-s="think" cx="62" cy="80" r="3.5" fill="none" stroke="${f}" stroke-width="3"/>
         <path data-s="sleep" d="M56 80 H64" stroke="${f}" stroke-width="3" stroke-linecap="round"/>
         <path data-s="happy" d="M52 76 Q60 90 68 76 Z" fill="${f}" stroke="${f}" stroke-width="2" stroke-linejoin="round"/>`;
  return eyes + mouth;
}

function head(instrument: Instrument, look: Look): string {
  return `${look.ears}
    <path d="M24 64 C24 22 96 22 96 64" fill="none" class="c-band"/>
    <circle cx="60" cy="68" r="34" class="c-body"/>
    ${face(instrument, look)}
    <ellipse cx="40" cy="77" rx="6" ry="3.5" class="c-blush"/>
    <ellipse cx="80" cy="77" rx="6" ry="3.5" class="c-blush"/>
    <rect x="16" y="52" width="14" height="26" rx="7" class="c-cup"/>
    <rect x="90" y="52" width="14" height="26" rx="7" class="c-cup"/>`;
}

// Head only, for the chat and the mixer.
export function characterSvg(instrument: Instrument, label: string): string {
  const look = LOOKS[instrument];
  return `<svg class="character c-${instrument}" viewBox="0 0 120 120" role="img" aria-label="${label}" style="--c-fill:${look.fill}">${head(instrument, look)}</svg>`;
}

// The whole member on the stage: body, feet and instrument.
export function figureSvg(instrument: Instrument, label: string): string {
  const look = LOOKS[instrument];
  return `<svg class="character figure c-${instrument}" viewBox="0 0 120 160" role="img" aria-label="${label}" style="--c-fill:${look.fill}">
    <ellipse cx="46" cy="154" rx="9" ry="5" class="c-foot"/><ellipse cx="74" cy="154" rx="9" ry="5" class="c-foot"/>
    <path d="M32 112 C32 96 88 96 88 112 L90 140 C90 152 30 152 30 140 Z" class="c-body"/>
    <g class="c-headgroup">${head(instrument, look)}</g>
    ${look.prop}
  </svg>`;
}

// The Producer: a cassette with reels for eyes. The reels spin while it plans a song.
export function producerSvg(): string {
  const reel = (cx: number) => `<g class="reel" style="transform-origin:${cx}px 57px">
      <circle cx="${cx}" cy="57" r="10" class="c-reel"/>
      <path d="M${cx} 49 V53 M${cx} 61 V65 M${cx - 8} 57 H${cx - 4} M${cx + 4} 57 H${cx + 8}" class="c-spoke"/>
      <circle cx="${cx}" cy="57" r="2.5" class="c-hub"/></g>`;
  return `<svg class="character producer" viewBox="0 0 120 120" role="img" aria-label="Producer">
    <rect x="8" y="22" width="104" height="76" rx="14" class="c-shell"/>
    <rect x="18" y="30" width="84" height="12" rx="4" class="c-label"/>
    <rect x="24" y="44" width="72" height="26" rx="13" class="c-window"/>
    ${reel(41)}${reel(79)}
    <path data-s="idle think sleep" d="M50 82 Q60 89 70 82" fill="none" class="c-smile"/>
    <path data-s="happy" d="M48 79 Q60 95 72 79 Z" class="c-open"/>
    <path d="M30 98 L36 108 H84 L90 98" class="c-base"/>
  </svg>`;
}
