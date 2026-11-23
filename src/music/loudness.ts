// How loud a note plays inside an arranged song. A section's energy scales every note, and a sparse section
// (one or two players, often the intro) gets a floor, so a soft, sparse part never plays near silent.

import type { Energy } from "./schema.ts";

export const ENERGY_GAIN: Record<Energy, number> = { low: 0.72, medium: 0.88, high: 1 };

// The quietest a note may play when it is one of only `players` sounding in a section.
export function sparseFloor(players: number): number {
  return players <= 1 ? 0.7 : players === 2 ? 0.55 : 0;
}

export function songNoteGain(velocityGain: number, energy: Energy, players: number): number {
  return Math.min(1, Math.max(velocityGain * ENERGY_GAIN[energy], sparseFloor(players)));
}

// Extra level, in dB, for each player in a sparse section, on top of the floor above. A soft part on its own
// (for example keys made softer and sparser, then a keys-only intro) measured about 30 dB under the full loop;
// the floor and this lift bring it to about 10 dB under, which still reads as a quiet intro.
export function sparseMakeupDb(players: number): number {
  return players <= 1 ? 12 : players === 2 ? 5 : 0;
}
