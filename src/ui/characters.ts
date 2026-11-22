// Four felt-toy band members. One shared trait: the same loud headphones.

import type { Instrument } from "../music/theory.ts";

interface Look {
  fill: string;
  face: string; // eyes and mouth colour
  ears: string;
}

const LOOKS: Record<Instrument, Look> = {
  drums: {
    fill: "var(--felt-charcoal)",
    face: "var(--surface)",
    ears: `<circle cx="34" cy="40" r="13" class="c-body"/><circle cx="86" cy="40" r="13" class="c-body"/>
           <circle cx="34" cy="40" r="6" class="c-inner"/><circle cx="86" cy="40" r="6" class="c-inner"/>`,
  },
  bass: {
    fill: "var(--surface)",
    face: "var(--ink)",
    ears: `<path d="M28 52 L34 16 L58 38 Z" class="c-body"/><path d="M92 52 L86 16 L62 38 Z" class="c-body"/>`,
  },
  keys: {
    fill: "var(--felt-grey)",
    face: "var(--ink)",
    ears: `<ellipse cx="45" cy="24" rx="9" ry="24" class="c-body"/><ellipse cx="75" cy="24" rx="9" ry="24" class="c-body"/>
           <ellipse cx="45" cy="26" rx="4" ry="15" class="c-inner"/><ellipse cx="75" cy="26" rx="4" ry="15" class="c-inner"/>`,
  },
  lead: {
    fill: "var(--ink)",
    face: "var(--surface)",
    ears: `<path d="M52 36 C52 22 58 16 62 12 C62 22 66 26 70 34 Z" class="c-body"/>`,
  },
};

export function characterSvg(instrument: Instrument, label: string): string {
  const look = LOOKS[instrument];
  const mouth =
    instrument === "lead"
      ? `<path d="M52 74 L68 74 L60 86 Z" class="c-signal"/>`
      : `<path d="M54 78 Q60 84 66 78" fill="none" stroke="${look.face}" stroke-width="3" stroke-linecap="round"/>`;
  return `<svg class="character c-${instrument}" viewBox="0 0 120 120" role="img" aria-label="${label}" style="--c-fill:${look.fill}">
    ${look.ears}
    <path d="M24 64 C24 22 96 22 96 64" fill="none" class="c-band"/>
    <circle cx="60" cy="68" r="34" class="c-body"/>
    <circle cx="47" cy="64" r="4.5" fill="${look.face}"/>
    <circle cx="73" cy="64" r="4.5" fill="${look.face}"/>
    <ellipse cx="40" cy="77" rx="6" ry="3.5" class="c-blush"/>
    <ellipse cx="80" cy="77" rx="6" ry="3.5" class="c-blush"/>
    ${mouth}
    <rect x="16" y="52" width="14" height="26" rx="7" class="c-cup"/>
    <rect x="90" y="52" width="14" height="26" rx="7" class="c-cup"/>
  </svg>`;
}
