# Edit requests: 2026-11-22-on-device-restraint

Mode only_on_device, Chrome 158, built-in model available. 50 cases.

| Measure | Result | Bar | Pass |
|---|---|---|---|
| Valid answers | 50/50 | >= 49/50 | yes |
| Answered on this computer | 50/50 | >= 48/50 | yes |
| Right member and direction | 38/50 | >= 38/50 | yes |
| Lead over the word list | 24 (38 vs 14) | >= 8 | yes |
| Settings left alone when they should be | 20/47 moved (43%) | <= 20% moved | no |
| Speed | median 1538.5 ms, p90 1617 ms | median <= 4,000 ms, p90 <= 8,000 ms | yes |

| Group | Model | Word list | Cloud reference (2026-11-22-cloud) |
|---|---|---|---|
| plain (20) | 17 | 10 | 20 |
| scene (15) | 9 | 0 | 12 |
| indirect (10) | 7 | 2 | 9 |
| band (5) | 5 | 2 | 5 |
| all | 38 | 14 | 46 |

Member right: model 50, word list 44, cloud 46. Mood right (where a mood was expected): model 15/16, word list 2/16, cloud 13/16.
Cloud reference speed: median 3486 ms, p90 9190 ms.

## Every case

| Case | Message | Model | Word list |
|---|---|---|---|
| plain-01 | @gus can you hit a bit harder | pass: drums d2 r1 s0 b2 tense | pass: drums d0 r0 s0 b1 unchanged |
| plain-02 | Nell, move the bass up an octave maybe? | pass: bass d1 r1 s0 b1 unchanged | pass: bass d0 r1 s0 b0 unchanged |
| plain-03 | drums are way too much rn, can u chill out a bit | pass: drums d-2 r-1 s0 b-1 tense | pass: drums d-2 r0 s0 b-2 calm |
| plain-04 | otis make those chords sparkle, take them up top | pass: keys d-1 r2 s0 b1 happy | miss: keys d0 r0 s0 b0 unchanged |
| plain-05 | the drummer should lay off the cymbals a bit | miss: drums d-1 r1 s-1 b0 unchanged | miss: drums d0 r0 s0 b0 unchanged |
| plain-06 | wren the tune needs to go higher | pass: lead d1 r2 s0 b1 dreamy | pass: lead d0 r1 s0 b0 unchanged |
| plain-07 | bass line's kinda stiff, give it some groove | pass: bass d2 r0 s1 b2 happy | miss: drums d0 r0 s-1 b0 unchanged |
| plain-08 | Gus, keep it dead straight, no shuffle | pass: drums d0 r0 s-2 b0 unchanged | pass: drums d0 r0 s-1 b0 unchanged |
| plain-09 | keys quieter pls | pass: keys d-1 r-1 s0 b-1 calm | pass: keys d0 r0 s0 b-1 unchanged |
| plain-10 | @wren dont leave so much empty space between phrases, keep it going | miss: lead d-1 r0 s0 b1 unchanged | miss: lead d-2 r0 s0 b0 unchanged |
| plain-11 | Nell go deeper, like really low and rumbly | pass: bass d2 r-1 s0 b0 unchanged | pass: bass d0 r-2 s0 b0 unchanged |
| plain-12 | otis just hold each chord and let it ring out, don't keep re-hitting | pass: keys d-1 r0 s0 b0 calm | miss: keys d0 r0 s0 b0 unchanged |
| plain-13 | drums, louder | pass: drums d2 r-2 s1 b2 happy | pass: drums d0 r0 s0 b1 unchanged |
| plain-14 | wren play it softer and gentler | pass: lead d-1 r0 s0 b-1 dreamy | pass: lead d0 r0 s0 b-1 unchanged |
| plain-15 | can the bass get a bit more punch | pass: bass d1 r0 s0 b1 happy | miss: bass d0 r0 s0 b0 unchanged |
| plain-16 | @otis add some little fills between the chords, keep it moving | pass: keys d1 r1 s1 b1 happy | pass: keys d1 r0 s0 b0 unchanged |
| plain-17 | gus more ride and hats, less tom stuff | miss: drums d1 r-1 s0 b1 unchanged | miss: drums d0 r0 s0 b0 unchanged |
| plain-18 | the melody should sit lower, under the chords | pass: lead d-1 r-1 s0 b0 unchanged | miss: keys d0 r-1 s0 b0 unchanged |
| plain-19 | Nell keep the bass right on the beat, stop pushing it around | pass: bass d-1 r0 s-1 b0 tense | miss: drums d0 r0 s-1 b0 unchanged |
| plain-20 | wren can the melody have more of a shuffle feel, kinda lazy and off the beat | pass: lead d-1 r0 s2 b1 dreamy | miss: drums d0 r0 s1 b0 calm |
| scene-01 | @gus play it like it's 5pm friday and the whole office is heading out | pass: drums d1 r1 s1 b1 happy | miss: drums d0 r0 s0 b0 unchanged |
| scene-02 | nell give me a bassline for reading in a quiet cafe on a sunday | miss: bass d-1 r0 s0 b0 calm | miss: bass d0 r0 s0 b-1 unchanged |
| scene-03 | otis chords like you just walked out of a job interview that went really well | pass: keys d-2 r-1 s0 b1 happy | miss: keys d0 r0 s0 b0 unchanged |
| scene-04 | Wren, melody for lying on a rooftop looking at stars after a night out | miss: lead d0 r1 s1 b1 dreamy | miss: lead d0 r0 s0 b0 dreamy |
| scene-05 | drums, it's an hour before the group project is due and nobody's started | pass: drums d1 r-1 s2 b1 tense | miss: drums d0 r0 s0 b0 unchanged |
| scene-06 | @nell play it like getting ready to go out with friends on saturday | pass: bass d1 r0 s1 b1 happy | miss: bass d0 r0 s0 b0 unchanged |
| scene-07 | keys, this is the last class of the day and the clock isn't moving | miss: keys d-1 r1 s0 b0 dreamy | miss: keys d0 r0 s0 b0 unchanged |
| scene-08 | wren the melody for a road trip with the windows down | pass: lead d1 r-1 s1 b1 happy | miss: lead d0 r0 s0 b0 unchanged |
| scene-09 | gus play it like a lazy sunday doing laundry | pass: drums d-1 r1 s-1 b-1 calm | miss: drums d0 r0 s1 b0 calm |
| scene-10 | @nell my friend just cancelled plans on me last minute, play it like that | miss: bass d1 r0 s-1 b2 sad | miss: bass d0 r0 s0 b0 unchanged |
| scene-11 | otis it's the first snow of the year and i'm walking to class | miss: keys d-1 r-1 s0 b1 dreamy | miss: keys d0 r0 s0 b0 unchanged |
| scene-12 | wren play the tune like you just got dumped over text | miss: lead d1 r1 s1 b1 sad | miss: lead d0 r0 s0 b0 unchanged |
| scene-13 | Gus, dancing in the kitchen with my roommates while we make dinner | pass: drums d1 r1 s1 b1 happy | miss: drums d0 r0 s0 b0 unchanged |
| scene-14 | nell play it like you just won the office trivia night | pass: bass d1 r0 s2 b1 happy | miss: bass d0 r0 s0 b0 unchanged |
| scene-15 | wren tune for being half asleep in a 9am lecture | pass: lead d-1 r1 s-2 b-1 dreamy | miss: lead d0 r0 s0 b0 unchanged |
| indirect-01 | @gus not so loud, the neighbours | pass: drums d-1 r-1 s0 b-1 tense | pass: drums d0 r0 s0 b-1 unchanged |
| indirect-02 | nell less notes but more punch | pass: bass d-1 r0 s0 b1 unchanged | miss: bass d0 r0 s0 b0 unchanged |
| indirect-03 | the bass is kinda drowning out the melody | pass: bass d-1 r0 s0 b-1 unchanged | miss: bass d0 r0 s0 b0 unchanged |
| indirect-04 | keys sound muddy, everything's stuck down at the bottom | miss: keys d2 r1 s-1 b-1 tense | miss: keys d0 r-1 s0 b0 unchanged |
| indirect-05 | wren the melody's tripping over itself, way too many notes | pass: lead d-2 r0 s-1 b-1 tense | miss: lead d0 r0 s0 b0 unchanged |
| indirect-06 | gus the beat's not stiff enough lol, it's swinging all over the place | miss: drums d1 r-1 s1 b1 happy | miss: drums d0 r0 s1 b0 unchanged |
| indirect-07 | otis higher but quieter | pass: keys d-1 r2 s0 b-1 dreamy | pass: keys d0 r1 s0 b-1 unchanged |
| indirect-08 | drums are too thin, it's all hihat and no kick | pass: drums d2 r-2 s-1 b1 tense | miss: drums d0 r0 s0 b0 unchanged |
| indirect-09 | nell make it more like the drums, tight and on the grid | miss: bass d-1 r0 s1 b0 tense | miss: drums d0 r0 s-1 b0 unchanged |
| indirect-10 | the melody's sleepier than the chords, wake it up a bit | pass: lead d1 r1 s1 b1 dreamy | miss: keys d0 r0 s0 b0 unchanged |
| band-01 | everyone bring it down a notch, it's getting loud | pass: everyone d-1 r0 s-1 b-1 calm | miss: everyone d0 r0 s0 b1 unchanged |
| band-02 | ok whole band, more energy!! | pass: everyone d2 r1 s1 b1 happy | pass: everyone d0 r0 s0 b1 unchanged |
| band-03 | y'all this is too happy for my mood today, can it be a bit more moody | pass: everyone d1 r-1 s0 b-1 tense | miss: everyone d0 r0 s0 b0 happy |
| band-04 | let's give it more swing, everybody loosen up | pass: everyone d2 r-1 s2 b1 happy | pass: everyone d0 r0 s1 b0 unchanged |
| band-05 | too many things going on at once, can everyone leave more room | pass: everyone d-1 r0 s0 b-1 calm | miss: everyone d0 r0 s0 b0 unchanged |