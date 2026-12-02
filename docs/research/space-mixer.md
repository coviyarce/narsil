# Synth research: Space and Mixer

Package D1, lifecycle stage 3 (PLAN.md, "The lifecycle of a new component or piece"). Written 2026-12-02.
The owner picks. Nothing here changes `src/core/manifest/pieces/space.js` or `mixer.js`.

---

## 1. Space (reverb)

### 1.1 Comparison

| | Narsil today | Strudel | ValhallaRoom | Ableton Reverb | OP-1 (Spring) | Roland Space Echo (spring) |
| --- | --- | --- | --- | --- | --- | --- |
| Level name | Mix (`room`), 0 to 1, default 0.3 | `room`, "level". It is a send | Mix, dry to wet, a sine/cosine crossfade | Dry/Wet | send | Reverb Volume |
| Size or length | Size (`roomsize`), 0 to 10, step 0.1, default 2 | `roomsize` (aliases `rsize`, `sz`, `size`), "size between 0 and 10". In the code it is passed to the reverb as `duration` in seconds | Size (the room) and Decay (the tail) are two controls | Size ("the room's volume") and Decay (time for the tail to fall 60 dB) are two controls | turns, damping | n/a |
| Pre-delay | none | none found | PreDelay, in ms | Predelay, in ms; the manual says 1 to 25 ms is natural | none | n/a |
| Tone | none | `roomlp` (start of the low-pass, Hz), `roomdim` (low-pass at -60 dB, Hz), `roomfade` (seconds) | Mod, Depth, and cut filters | Input low cut and high cut, Chorus, Early Reflections | tone | n/a |
| Defaults | 0.3 and 2 | the reverb builds with `duration` 2, fade 0.1, lp 15000, dim 1000 when nothing is set | n/a | n/a | n/a | n/a |
| Shown first | Mix, Size | n/a | Mix, PreDelay, Decay, Size, Depth | Dry/Wet, Decay, Size, Predelay | tone, turns, damping, send | Reverb Volume |

### 1.2 Observations

- **Strudel's "size" is the length of the tail.** The code reads `roomsize` and hands it to the reverb as its duration in
  seconds. Valhalla and Ableton both keep Size (how big the room is) and Decay (how long the tail rings) apart. A user who
  comes from those will turn Size and hear the tail get longer. That is fine, but the word is wrong. "Decay", in seconds,
  is the honest name for this knob.
- **Changing it rebuilds the reverb.** The engine only rebuilds when a value changes, and a rebuild makes a new impulse
  response. A live sweep of size would click or drop out. Narsil already keeps Size off the live list. Keep it that way.
- Mix is a **send** in Strudel, like Space Echo's Reverb Volume. The dry sound is untouched.
- Every reverb here offers **pre-delay**. Strudel has none. The cheapest stand-in is a short Echo, which is a trick, not
  a control.
- Strudel does give a brightness control (`roomlp`, `roomdim`). Narsil does not expose them. A "dark" to "bright" knob
  is the most common second reverb control (Ableton's high cut, Valhalla's cut filters).

### 1.3 What a trance performer reaches for

- **Level**, swept up in the breakdown for a wash, cut for the drop (the video: "reverb/delay" on the vocal).
- **Decay**, long in the breakdown, short on the drop so it does not smear the kick.
- Brightness, sometimes, to keep the wash from hissing.

### 1.4 Problems in today's piece

1. **"Size" means "decay" in Strudel.** The label misleads.
2. **Size is a linear 0 to 10 knob.** The useful zone for a groove is 0.5 to 4 s. The top 6 seconds is a cathedral.
3. **No tone control,** though Strudel offers one.
4. **Mix is a send,** so the glossary should not say "how much of the room you hear" as if it were a blend. It is close,
   but not exact.
5. **No pre-delay.** An engine limit, not a Narsil fault.

### 1.5 RECOMMENDATION (Space)

```
 props:
   mix
-    label 'Mix'
+    label 'Level'
     (min 0, max 1, default 0.3, live, primary: keep)
   size
-    label 'Size', min 0, max 10, step 0.1, default 2
+    label 'Decay', min 0.2, max 10, step 0.1, curve 'log', unit 's', default 2
+    # not live: changing it rebuilds the reverb. 2 s is the engine's own default.
+  (new, optional)
+    { name: 'bright', label: 'Brightness', method: 'roomlp', type: 'number',
+      min: 500, max: 20000, curve: 'log', unit: 'Hz', default: 15000 }
+    # 15000 is the engine's own default. Verify with a listen test that this low-pass is audible below about 8000.
 macros:
   ['mix', 'size']      (unchanged; the property name stays 'size' so saved projects still load)
 glossary:
-  'Adds reverb, so the sound seems to fill a room. Mix sets how much of the room you hear, and size sets how big the room sounds.'
+  'Adds reverb, so the sound seems to ring in a room. Level is how much room you hear. Decay is how long it rings
+   after the sound stops. Longer decay is bigger and washier.'
```

Keep the property **name** `size` and only change the label, so saved code and the parser still map `roomsize` to it.
Do not rename the `method`.

**The three that matter most:** (1) label Size as Decay, in seconds; (2) log curve with a 0.2 s floor; (3) rename Mix to
Level and keep Decay off the live list.

---

## 2. Mixer

### 2.1 Comparison

| | Narsil today | Strudel | Ableton Utility | Ableton Compressor sidechain | Kickstart 2 | LFOTool |
| --- | --- | --- | --- | --- | --- | --- |
| Level | Level (`gain`), 0 to 2, default 1, linear | `gain`, "an exponential amount". Default 0.8. `NaN` falls back to 1 | Gain: -inf to +35 dB. Arrow keys step 1 dB | Gain (trigger level) and Dry/Wet | none (it is a ducking shape) | none |
| Pan | Pan (`pan`), 0 to 1, default 0.5 | `pan`, "between 0 and 1, from left to right". The engine maps it to -1 to 1 on a stereo panner | Balance (no range printed in the text read) | n/a | n/a | Can move pan |
| Post gain | Post gain (`postgain`), 0 to 2, default 1 | `postgain`, "applied after all effects". Default 1 | Output-style trims | n/a | n/a | n/a |
| Ducking depth | Duck depth (`duckdepth`), 0 to 1, default 1 | `duckdepth`, "depth of modulation from 0 to 1". The gain is `clamp(1 - sqrt(depth), 0.01, 1)` | Compressor ratio and threshold | Compressor knobs, not depth | Mix: "5 to 25 percent for subtle, 75 to 100 percent for obvious pumping" | Depth |
| Ducking time | Duck attack (`duckattack`), 0 to 2 s, default 0.1 | `duckattack` = "time required for the ducked signal to return to normal volume", default 0.1 s, floor 2 ms. `duckonset` = time to reach the lowest volume, default 0 | Release | Release (the recovery) and Attack (the dip) | Length (a curve) | Rate, synced to BPM |
| Ducking target | Duck target (`duckorbit`), a track | `duckorbit` (alias `duck`), "target orbit". Set on the **trigger**, it names the track that is ducked | Source is chosen on the **ducked** track | Source is chosen on the **ducked** track | Trigger by sync, MIDI or audio, placed on the ducked track | Placed on the ducked track |
| Hidden | Orbit (`orbit`) | `orbit` | n/a | n/a | n/a | n/a |
| Shown first | Level, Pan, Duck depth (macros) | n/a | Gain, Width, Balance | Threshold, Ratio, Attack, Release | Mix, Length, Curve | Rate, Depth |

### 2.2 Observations

- **Two ways to say the same thing about ducking.** In Ableton, Kickstart and LFOTool the ducked track carries the
  effect and chooses where the trigger comes from. In Strudel the trigger track names the track to duck. Narsil follows
  Strudel, because it prints Strudel. The label "Duck target" is correct but easy to misread as "the thing that makes the
  ducking happen".
- **Strudel's `duckattack` is a recovery time.** In compressor words that is Release. The word "attack" in Strudel is the
  time back up. A user who knows Ableton will expect it to be the time down.
- **Depth is not linear.** The gain falls as `1 - sqrt(depth)`. Depth 0.25 gives half volume (-6 dB). 0.5 gives
  0.29 (-11 dB). 0.8 gives 0.11 (-19 dB). 1 gives the floor of 0.01, which is about -40 dB. The last 20 percent of the
  knob is the difference between "deep" and "gone".
- **The kick comes every 0.43 s at 140 BPM.** A recovery longer than that never lets the ducked track come back. Narsil
  allows up to 2 s.
- **Gain is exponential and its default is 0.8 in Strudel.** Narsil's default is 1, which is louder than an unset track.
  A new Mixer is therefore not neutral.
- **Pan is centred at 0.5 and equal-power.** The Web Audio stereo panner follows an equal-power law
  ([spec](https://webaudio.github.io/web-audio-api/#stereopanner-algorithm)). A pan pot has a centre detent on hardware.
  Narsil's pan has no centre mark.
- Channel strips use **dB faders**. Strudel's gain is a linear-looking number through a curve whose exponent was not
  found in the files read, so a true dB readout cannot be promised. Keep the number.

### 2.3 What a trance performer reaches for

- **Level** on each track: pull the kick out for the breakdown, ride the pad in.
- **Duck depth** on the kick: how hard the pad and acid line get out of the way. The template uses 0.8.
- **Recovery** (duck attack), to make the pump bounce with the tempo.
- Pan is mostly set once, with an occasional sweep on a hat or a riser.

### 2.4 Problems in today's piece

1. **Default level 1** is louder than Strudel's own 0.8, so adding a Mixer changes the sound.
2. **Duck attack** is the wrong word for what it does. It is a recovery time.
3. **Duck attack range 0 to 2 s** is mostly useless. 20 to 500 ms matters. A linear knob hides it.
4. **Duck depth** is a squared-root taper in the engine, so a linear knob feels abrupt near the top. Show it as a
   percent and keep the default at 0.8 rather than 1.
5. **Duck target** is easy to misread.
6. **Pan** has no centre detent and is not live.
7. **Post gain** next to Level is confusing: two gains.
8. **No duck onset** (`duckonset`), the time it takes to go down, though Strudel has it.

### 2.5 RECOMMENDATION (Mixer)

```
 props:
   level
     label 'Level'  (min 0, max 2, step 0.01, live, primary: keep)
-    default 1
+    default 0.8                   # Strudel's own default: a new Mixer changes nothing
   pan
-    min 0, max 1, step 0.01, default 0.5
+    min 0, max 1, step 0.01, default 0.5, live: true, centre detent at 0.5
+    # shown as L100 .. C .. R100 if the format hook allows it
   postGain
-    label 'Post gain'
+    label 'Output trim'
+    # hide from the strip; keep it in the inspector under an advanced fold
   duckTarget
-    label 'Duck target'
+    label 'Ducks this track'
+    # you pick the track that gets quieter. The glossary says it
   duckDepth
-    label 'Duck depth', default 1
+    label 'Duck depth', default 0.8, shown as a percent
   duckAttack
-    label 'Duck attack', min 0, max 2, default 0.1
+    label 'Duck recovery', min 0.02, max 0.5, step 0.01, curve 'log', default 0.1, unit 's'
+  (new, optional)
+    { name: 'duckOnset', label: 'Duck dip time', method: 'duckonset', type: 'number',
+      min: 0, max: 0.1, step: 0.001, default: 0, unit: 's' }
 macros:
-  ['level', 'pan', 'duckDepth']
+  ['level', 'duckDepth', 'duckAttack']
 glossary:
-  'Sets how loud the track is and where it sits between left and right. Ducking lowers another track each time this one plays, so the two do not fight.'
+  'Sets how loud the track is and where it sits between left and right. Ducking makes another track get quieter each
+   time this one plays, then come back. Pick which track gets quieter, how far it dips, and how fast it comes back.'
```

Keep the property **names** (`duckAttack` and the rest) and change labels only, so saved projects still load.
Choosing `duckAttack` as the macro replaces Pan, which is mostly set once.

**The three that matter most:** (1) default Level 0.8 and default Duck depth 0.8, so a new module is neutral and the
template matches; (2) rename Duck attack to Duck recovery, 20 to 500 ms on a log curve; (3) relabel Duck target as
"Ducks this track" and make Pan live with a centre detent.

---

## Sources

Strudel and superdough (read 2026-12-02, current `main` on Codeberg):

- [superdough.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/superdough/superdough.mjs): `gain` 0.8, `postgain` 1, `pan` mapped to -1..1, `room` as a send.
- [reverb.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/superdough/reverb.mjs): reverb `duration` in seconds, defaults 2, fade 0.1, lp 15000, dim 1000.
- [superdoughoutput.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/superdough/superdoughoutput.mjs): ducking maths (`1 - sqrt(depth)`, floor 0.01, attack floor 2 ms), rebuild on change.
- [controls.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/core/controls.mjs): `room`, `roomsize`, `roomfade`, `roomlp`, `roomdim`, `gain`, `postgain`, `pan`, `duckorbit`, `duckdepth`, `duckattack`, `duckonset`.
- [Strudel effects docs](https://strudel.cc/learn/effects/).

References:

- Ableton Live 12 manual, Reverb, Utility, Compressor sidechain (partly read): [Live Audio Effect Reference](https://www.ableton.com/en/live-manual/12/live-audio-effect-reference/).
- ValhallaRoom controls: [high level sliders](https://valhalladsp.com/?p=734) and [the late controls](https://valhalladsp.com/?p=781). The page itself blocked a direct read, so the details come from search extracts.
- Teenage Engineering OP-1 Spring: [OP-1 reference](https://teenage.engineering/guides/op-1/original/reference).
- Roland RE-201 Reverb Volume: [UAD RE-201 manual](https://help.uaudio.com/hc/en-us/articles/33538271334164-Roland-RE-201-Space-Echo-Manual).
- Kickstart 2 (Mix guidance, curves, trigger modes): [Cableguys manual](https://www.cableguys.com/downloads/Nicky-Romero-Kickstart-2-Manual.pdf), read through a search extract; a direct fetch failed.
- LFOTool: [Xfer product page](https://www.xferrecords.com/products/lfo-tool) and tutorials. The official manual was not found. Only rate (BPM or Hz), depth and envelope mode are confirmed.
- Web Audio stereo panner law: [Web Audio API spec](https://webaudio.github.io/web-audio-api/#stereopanner-algorithm).

Not checked: Lexicon reverb manuals, and Ableton Compressor's own parameter ranges (the page slice with Compressor was not
readable). The Ableton Utility "Pan" control is called Balance in the text read.
