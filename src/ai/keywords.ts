// A word-list reader for band messages, with no model. It is the yardstick the on-device model
// has to beat: if a list of words did as well, the model would be decoration.
// Written before any test message existed, and not tuned on them.

import { NO_EDIT, type Level, type Mood, type Setting } from "../music/compose.ts";
import type { EditRequest, Member } from "./intent-prompt.ts";

const MEMBER_WORDS: [Member, RegExp][] = [
  ["everyone", /\b(everyone|everybody|every ?one|all of you|you all|y'?all|whole band|the band|band,|guys|team)\b/],
  ["drums", /\b(gus|drums?|drummer|beats?|kick|snare|hi-?hats?|hats|cymbals?|toms?|percussion|groove)\b/],
  ["bass", /\b(nell|bass|bassline|bass line|low end)\b/],
  ["keys", /\b(otis|keys|keyboard|piano|chords?|organ|synth)\b/],
  ["lead", /\b(wren|melody|lead|tune|hook|top line|riff)\b/],
];

type Rule = [Setting, 1 | -1, RegExp];
const RULES: Rule[] = [
  ["density", 1, /\b(busier|busy|more notes|fuller|full|denser|dense|fill(s|ed)?|faster|extra|add (more|some)|more going on|lots of notes|crowded)\b/],
  ["density", -1, /\b(sparser|sparse|fewer|simpler|simple|minimal|space|spacious|breathe|strip(ped)? (it )?(back|down)|less going on|empty|calm down|chill out|slow(er)? down|stripped)\b/],
  ["register", 1, /\b(higher|high|up an octave|go up|raise|lift|soar|squeaky|bright(er)? notes)\b/],
  ["register", -1, /\b(lower|low|deeper|deep|down an octave|go down|bottom|heavier|rumble|rumbly|boomy|growl)\b/],
  ["swing", 1, /\b(bouncy|bouncier|bounce|swing|swingy|swung|groovy|groovier|funky|funkier|syncopated|syncopate|off ?beat|off the beat|skip(py)?|shuffle|shuffly|dance|danceable|wonky|laid back|lazy)\b/],
  ["swing", -1, /\b(straight|straighter|steady|steadier|on the beat|on beat|march|marching|stiff|tight|tighter|robotic|even|square|quantized|quantised)\b/],
  ["brightness", 1, /\b(brighter|bright|punchy|punchier|louder|loud|harder|hit harder|energy|energetic|pump(ed)?|hype|hyped|sharp|aggressive|bold|intense|power|powerful|kick it up|fired up)\b/],
  ["brightness", -1, /\b(softer|soft|quieter|quiet|gentle|gentler|darker|dark|mellow|muted|warm|warmer|hush|whisper|tender|lighter touch|less loud|chill|subtle)\b/],
];

const MOODS: [Exclude<Mood, "unchanged">, RegExp][] = [
  ["happy", /\b(happy|happier|sunny|cheerful|joyful|upbeat|fun|playful|celebrat\w*|party|good mood|bright day)\b/],
  ["sad", /\b(sad|sadder|melancholy|blue|gloomy|rain(y)?|lonely|down in|heartbroken|moody|grey|gray|tired)\b/],
  ["calm", /\b(calm|calmer|chill|relaxed|relaxing|lazy|sleepy|peaceful|cozy|cosy|easy|slow)\b/],
  ["tense", /\b(tense|nervous|anxious|stress\w*|rush\w*|hurry|deadline|exam|panic|late|urgent|suspense)\b/],
  ["dreamy", /\b(dreamy|dream|floaty|floating|hazy|spacey|spacy|night sky|stars|ethereal|magical)\b/],
];

const STRONG = /\b(much|way|a lot|lots|really|very|super|so much|totally|extremely|massively)\b/;
// "not so busy", "less busy", "too busy": the word that follows flips direction.
const FLIP = /\b(not|less|too|no|never|don't|dont|stop|without)\s+(so\s+|as\s+|that\s+|very\s+|being\s+)?$/;

export function keywordEdit(message: string): EditRequest {
  const text = message.toLowerCase();
  let member: Member = "everyone";
  const at = /@(\w+)/.exec(text);
  const scan = at ? at[1] : text;
  for (const [m, re] of MEMBER_WORDS) {
    if (re.test(scan)) {
      member = m;
      break;
    }
  }
  const edit: EditRequest = { ...NO_EDIT, member, reply: "On it." };
  const strength: Level = STRONG.test(text) ? 2 : 1;
  for (const [setting, sign, re] of RULES) {
    const g = new RegExp(re.source, "g");
    for (const m of text.matchAll(g)) {
      const before = text.slice(0, m.index);
      const flipped = FLIP.test(before) || (m[0] === "busy" && /\btoo\s+$/.test(before));
      const dir = (flipped ? -sign : sign) as 1 | -1;
      if (edit[setting] === 0) edit[setting] = (dir * strength) as Level;
    }
  }
  for (const [mood, re] of MOODS) {
    if (re.test(text)) {
      edit.mood = mood;
      break;
    }
  }
  return edit;
}
