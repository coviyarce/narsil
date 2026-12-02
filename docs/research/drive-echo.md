# Synth research: Drive and Echo

Package D1, lifecycle stage 3 (PLAN.md, "The lifecycle of a new component or piece"). Written 2026-12-02.
The owner picks. Nothing here changes `src/core/manifest/pieces/drive.js` or `echo.js`.

---

## 1. Drive

### 1.1 Comparison

| | Narsil today | Strudel | Ableton Saturator | Ableton Overdrive | OP-1 (nearest effect: Punch) | Elektron Digitakt |
| --- | --- | --- | --- | --- | --- | --- |
| Main control name | Amount (`distort`) | `distort` (alias `dist`), "CAUTION: it can get loud" | Drive | Drive ("0% does not mean zero distortion") | punch, power | Overdrive on the SRC page |
| Range and unit | 0 to 10, step 0.1, default 1, linear | "usually between 0 and 10" and depends on the signal level. No unit | Input gain before the shaper, -36 to 36 dB | A percent | Four encoders, no units | A 0 to 127 style value (forum discussion; the manual text could not be read) |
| Level after the effect | Level (`distortvol`), 0 to 2, default 1 | Linear postgain, default 1. Set as the second value, `distort("8:.4")` | Output, set separately | Not in the text read | none | The output level is separate |
| Type or curve | Type (9 shapes), default S-curve | `scurve`, `soft`, `hard`, `cubic`, `diode`, `asym`, `fold`, `sinefold`, `chebyshev`. Unknown names fall back to `scurve` | Curve: Analog Clip, Soft Sine, Medium Curve, Hard Curve, Sinoid Fold, Digital Clip, Bass Shaper | none (one circuit) | fixed | fixed |
| Tone | none | none | Color filters (Amt Lo, Amt Hi, Frequency, Width) | Tone, a high-pass after the distortion | tone effects are separate | none |
| Dry and wet | none | none | Dry/Wet | Dry/Wet | none | none |
| Shown first | Amount, Type (macros) | n/a | Drive, Curve, Output, Dry/Wet | Drive, Dynamics, Tone | n/a | n/a |

### 1.2 Observations

- Every reference calls the main knob **Drive**, and it comes first. Narsil calls it Amount.
- Saturator lists its curves from soft to harsh, and gives names a producer can read. Narsil lists them in the order
  Strudel indexes them, which is not a soft-to-hard order.
- Saturator and Overdrive both have Dry/Wet. Strudel's `distort` has none, so Narsil cannot offer one without a new
  engine path. Say so in the glossary, do not fake it.
- Strudel's `scurve` is `((1 + k) * x) / (1 + k * |x|)`, and `soft` is `tanh(x * (1 + k))`. At `distort` 0 they pass the
  sound through. So 0 is truly clean, unlike Overdrive.
- The warning "it can get loud" is in Strudel's own docs, which is why Level exists.

### 1.3 What a trance performer reaches for

The reference video types `.diode("1:.7")`: amount 1, volume 0.7, type diode. So the gesture is:

1. **Type**, picked once (diode is the video's choice).
2. **Drive**, pushed up on the acid line for a build.
3. **Level**, pulled down so the line does not jump out when drive goes up.

### 1.4 Problems in today's piece

1. **"Amount" is the wrong word.** Ableton, Elektron and FabFilter all say Drive. The module is already called Drive,
   so the knob reads "Drive: Amount".
2. **Level default is 1.** Strudel warns it can get loud, and the template and the video both set about 0.7. A new
   Drive module jumps in volume.
3. **Types are in Strudel's order,** not soft to hard. Hard to learn by ear.
4. **A linear 0 to 10 knob** puts most of the action in the bottom third. 1 to 3 is where the sound turns from warm to
   fuzzy.
5. **Level is not live,** but it is the knob you ride while drive moves.
6. **No Dry/Wet.** This is a limit of the engine. State it.

### 1.5 RECOMMENDATION (Drive)

```
 props:
   amount
-    label 'Amount'
+    label 'Drive'
     min 0, max 10, step 0.1, default 1, live: true, primary: true     (keep)
+    # optional, needs a new curve type ('pow', exponent 2) in NsPropNumber; if the owner does not want it, keep linear
   level
-    label 'Level', default 1
+    label 'Output', default 0.7, live: true
+    # 0.7 is what the template and the video use. Range 0 to 2 stays.
   type
-    options order: scurve, soft, hard, cubic, diode, asym, fold, sinefold, chebyshev
+    options order: soft, scurve, cubic, hard, diode, asym, fold, sinefold, chebyshev
+    # soft to harsh, like Saturator. The printed values do not change. Default stays 'scurve' (Strudel's own default).
 macros:
-  ['amount', 'type']
+  ['amount', 'type', 'level']
 glossary:
-  'Pushes the sound into crunch and grit. Higher amounts make it harsher, and the type changes how that crunch sounds.'
+  'Pushes the sound into warmth, crunch and grit. Turn Drive up for more. Output sets the loudness after it, so you can
+   keep the level steady. Type changes how it breaks up, from soft at the top of the list to harsh at the bottom.
+   There is no dry/wet blend: the whole sound goes through.'
```

**The three that matter most:** (1) rename Amount to Drive and Level to Output, Output default 0.7 and live; (2) reorder
the types from soft to harsh; (3) add Output as the third macro.

---

## 2. Echo

### 2.1 Comparison

| | Narsil today | Strudel | Roland RE-201 Space Echo | Boss DD-8 | Ableton Echo | Ableton Delay | OP-1 delay |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Level name | Mix (`delay`), 0 to 1, default 0.5 | `delay`, "level between 0 and 1". It is a send, the dry sound is untouched | Echo Volume | E.LEVEL, "volume of the effect sound" | Dry/Wet, plus Input | Dry/Wet | mix |
| Time name | Time (`delaytime`), 0 to 2 s, linear, default 0.25 | `delaytime` in seconds (aliases `delayt`, `dt`). `delaysync` in cycles (alias `ds`). Default sync is 3/16 of a cycle, a dotted eighth. If both are set, `delaytime` wins | Mode selector (12 positions, fixed head spacings) plus Repeat Rate as a trim | TIME knob: 20 to 800 ms in most modes, 300 to 5000 ms in Reverse. Tap tempo 67 to 10000 ms (24 to 300 BPM) | Sync switch: beat divisions (Notes, Triplet, Dotted, 16th) or milliseconds; Delay Offset adds swing | Time 1 ms to 5 s; Sync as sixteenth-note buttons with Offset | size, speed (the encoder labels) |
| Feedback name | Feedback (`delayfeedback`), 0 to 0.95, default 0.5 | `delayfeedback`, "between 0 and 1", values of 1 or more get louder. The engine clamps to 0 to 0.98. Default 0.5 | Intensity. Turned high it self-oscillates | FEEDBACK. Oscillation can happen | Feedback, with a phase invert button; no range printed | Feedback per channel | feedback |
| Ping-pong | none (not found in the superdough files read) | not found | none | none in this reading | Channel mode: Stereo, Ping Pong, Mid/Side | Ping Pong switch | none |
| Tone in the loop | none | none | Bass and Treble | Mode (Analog, Tape, Warm ...) | Filter with HP and LP | Filter with Freq and Width | n/a |
| Shown first | Mix, Time, Feedback | n/a | Mode, Repeat Rate, Intensity, Echo Volume | E.LEVEL, FEEDBACK, TIME, MODE | Sync, Time, Feedback, Dry/Wet | Time, Feedback, Dry/Wet | size, speed, feedback, mix |

### 2.2 Observations

- Hardware and DAW echoes put time first, then feedback, then level. Narsil puts Mix first because the mix is the
  performer's riding control. The OP-1 puts mix last. Both are fine. Time first matches the machines.
- Every DAW delay offers **sync**. Time in seconds is a studio-bench habit. At 140 BPM a bar is 1.714 s. A dotted eighth
  is 0.321 s and a plain eighth is 0.214 s. Narsil's default 0.25 s lands on neither, so the echo is off the grid.
- Strudel's own default is 3/16 of a cycle, a dotted eighth, the standard trance echo.
- Mix is a **send** in Strudel, not a blend. Ableton's Dry/Wet at 100 percent removes the dry sound. Strudel's `delay(1)`
  does not. So "Mix" overpromises. Space Echo's "Echo Volume" and the DD-8's "E.LEVEL" are the honest names.
- Space Echo and the DD-8 are both meant to self-oscillate at the top. Strudel's engine clamps at 0.98, so even a
  value of 1 will not run away. Narsil's cap of 0.95 is a safe stop slightly below it.

### 2.3 What a trance performer reaches for

- **Level**, swept up on the last bar of a phrase, the "throw" into the drop. The video drags `dly`.
- **Feedback**, raised on the throw so the tail lasts.
- **Time**, set once, to a dotted eighth. It should be one choice from a list, not a decimal.

### 2.4 Problems in today's piece

1. **No sync.** Time is only in seconds. The default is off the grid at 140 BPM.
2. **"Mix" is a send,** not a blend.
3. **Time is a linear 0 to 2 s knob** with step 0.01. The useful zone for a groove is 0.1 to 0.5 s.
4. **Feedback is not live,** but it is part of the throw.
5. **No tone or ping-pong control.** Strudel has neither in the files read, so this is an engine limit.

### 2.5 RECOMMENDATION (Echo)

```
 props:
   mix
-    label 'Mix'
+    label 'Level'
     (min 0, max 1, default 0.5, live, primary: keep)
+  (new) sync
+    { name: 'sync', label: 'Time', method: 'delaysync', type: 'enum', default: '0.1875',
+      options: 1/16 = 0.0625, 1/8 triplet = 0.08333, 1/8 = 0.125, dotted 1/8 = 0.1875,
+               1/4 = 0.25, dotted 1/4 = 0.375, 1/2 = 0.5 }
+    # values are fractions of a cycle (one bar). Verified: `delaysync` is a registered control (alias `ds`).
   time
-    label 'Time', min 0, max 2, step 0.01, default 0.25
+    label 'Time (free)', min 0.02, max 2, step 0.01, curve 'log', default unset
+    # prints only when set, and it overrides sync (the engine takes delaytime first). The glossary says so.
   feedback
-    min 0, max 0.95, default 0.5
+    min 0, max 0.95, default 0.5, live: true
 macros:
-  ['mix', 'time', 'feedback']
+  ['mix', 'sync', 'feedback']
 glossary:
-  'Repeats the sound after a short wait, like an echo in a hall. Feedback ...'
+  'Repeats the sound after a short wait. Time picks how long, in note lengths, so the echoes sit on the beat.
+   Level is how loud the repeats are, and the original sound stays as it is. Feedback sends each repeat back in,
+   so the echoes fade slowly.'
```

Open question for the owner: the manifest needs a way to say "print this property only when set" for `time`, and
"`time` replaces `sync`". If that is too much for 0.1, drop `time` and keep only the synced list.

**The three that matter most:** (1) a note-length Time list that prints `delaysync` (default dotted eighth); (2) rename
Mix to Level, because it is a send; (3) make Feedback live.

---

## Sources

Strudel and superdough (read 2026-12-02, current `main` on Codeberg):

- [superdough.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/superdough/superdough.mjs): `distortvol` 1, `distorttype` 0, `delayfeedback` 0.5, `delaysync` 3/16.
- [helpers.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/superdough/helpers.mjs): distortion shapes and fallback.
- [superdoughoutput.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/superdough/superdoughoutput.mjs): `getDelay`, feedback clamp 0 to 0.98.
- [controls.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/core/controls.mjs): `delay`, `delaytime`, `delaysync`, `delayfeedback`, `distort`, `distortvol`, `distorttype`.
- [Strudel effects docs](https://strudel.cc/learn/effects/): "usually between 0 and 10", `distort("8:.4")`.

References:

- Ableton Live 12 manual, Echo and Delay (read), Saturator and Overdrive (partly read): [Live Audio Effect Reference](https://www.ableton.com/en/live-manual/12/live-audio-effect-reference/).
- Ableton Saturator curve names and drive range (-36 to 36 dB): [Cycling 74 abl.dsp.saturator~](https://docs.cycling74.com/reference/abl.dsp.saturator~).
- Overdrive controls: [Sound On Sound, Live distortion effects](https://www.soundonsound.com/techniques/distortion-effects-live).
- Teenage Engineering OP-1 effect list (delay, punch and others, with the four encoder labels): [OP-1 reference](https://teenage.engineering/guides/op-1/original/reference). The OP-1 has no effect named Drive.
- Roland RE-201 Space Echo: [Roland technical specifications](https://support.roland.com/hc/en-us/articles/201964389-RE-201-Technical-Specifications) and [UAD RE-201 manual](https://help.uaudio.com/hc/en-us/articles/33538271334164-Roland-RE-201-Space-Echo-Manual).
- Boss DD-8 reference manual: [DD-8_Reference_eng03_W.pdf](https://static.roland.com/assets/media/pdf/DD-8_Reference_eng03_W.pdf) (time ranges and E.LEVEL as quoted in search extracts; no feedback range is given).
- Elektron Digitakt Overdrive: [Elektronauts thread](https://www.elektronauts.com/t/dt-overdrive/50741). Forum only, low confidence. The manual text could not be read.

Not checked: FabFilter Saturn's manual (no page was found), Lexicon-style delays, and the OP-1 delay's ranges.
