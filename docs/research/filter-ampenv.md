# Synth research: Filter and Amp envelope

Package D1, lifecycle stage 3 (PLAN.md, "The lifecycle of a new component or piece"). Written 2026-12-02.
The owner picks. Nothing here changes `src/core/manifest/pieces/filter.js` or `ampenv.js`.

## How to read this

- "Narsil today" is what the piece file says now.
- "Strudel" is what the published Strudel and superdough code does. Sources are at the end.
- Where a reference page could not be read in full, the cell says so. Nothing is guessed.

---

## 1. Filter

### 1.1 Comparison

| | Narsil today | Strudel (the engine) | Roland TB-303 / TB-03 | Minimoog Model D | OP-1 | Ableton Auto Filter |
| --- | --- | --- | --- | --- | --- | --- |
| Cutoff name | Cutoff | `lpf` (alias `cutoff`), "audible between 0 and 20000" Hz | CUT OFF FREQ | Cutoff frequency | "filter" and "filter cutoff freq" on the engine encoders | Freq |
| Cutoff range and curve | 20 to 20000 Hz, log, default 800 | 0 to 20000 Hz | One knob, no printed units | A panel scale in octave steps | One encoder, no units shown | Freq knob in Hz, log taper |
| Resonance name | Resonance (`lpq`) | `lpq`, documented 0 to 50 | RESONANCE | Emphasis (breaks into sine-wave oscillation at 10) | "resonance" on engines that have it | Res, in percent; self-oscillates on the non-Clean circuits |
| Resonance range | 0 to 50, default 1, linear | 0 to 50 | 0 to full, no units | 0 to 10 | 0 to full | 0 to 100 percent |
| Envelope depth name | Envelope (`lpenv`) | `lpenv`, "between 0 and n"; negative inverts | ENV MOD | Amount of contour | not exposed as one control | Envelope amount (bipolar) |
| Envelope depth units | -9 to 9, no unit shown | Octaves: the code uses `2 ** env` times the cutoff, clamped to 0 to 20000 Hz | None printed | A sweep of 0 to 4 octaves (service-manual figure, not the owner's manual) | n/a | Percent |
| Envelope times | Attack 0 to 4 s, Decay 0 to 4 s, Sustain 0 to 1 | `lpattack`, `lpdecay`, `lpsustain`. Strudel's own defaults when any is set: 5 ms, 140 ms, 0, 100 ms | One knob, DECAY only | Attack 10 ms to 10 s, Decay 10 ms to 10 s, Sustain 0 to 100 percent | n/a | Attack and Release only (it follows a signal, it is not a note envelope) |
| Which controls come first | Cutoff, Resonance, Envelope (macros) | n/a | CUT OFF FREQ, RESONANCE, ENV MOD, DECAY, ACCENT | Cutoff, Emphasis, Amount of contour, then Attack, Decay, Sustain | Cutoff, then resonance | Freq, Res, then Envelope, LFO |
| Slope or circuit | none | A choice of `12db`, `ladder`, `24db` inside superdough (the control name was not verified) | One fixed design | 24 dB ladder | fixed | 12 or 24 dB, four circuits (SVF, DFM, MS2, PRD) |
| High-pass | Low cut (`hpf`), 20 to 20000, default 20 | `hpf` | none | none | none | High-pass is a filter type, not a second knob |
| Accent | none | none | ACCENT (per step in the pattern) | none | none | none |

### 1.2 Observations

- Every hardware reference puts four things on the front: cutoff, resonance, envelope depth, and one time (decay).
  The 303 has no attack and no sustain knob at all. That matches the "acid line" in the reference video.
- Strudel's envelope depth is in octaves, like the Minimoog's 0 to 4 octave sweep. Narsil allows 9. Nine octaves from a
  cutoff of 100 Hz goes to 51 kHz and is clamped to 20 kHz. Past about 7 there is no extra sweep for a low cutoff.
- Strudel's filter envelope only turns on when one of the envelope values is set. Its own defaults (5 ms attack, 140 ms
  decay, sustain 0, release 100 ms) make a short pluck. Narsil's decay default of 0.2 is close.
- No reference gives the filter envelope the same names as the amp envelope. Narsil's inspector shows "Attack" and
  "Decay" under Filter and again under Amp envelope.

### 1.3 What a trance performer reaches for

From `docs/BRIEF.md`, the reference video drags `acidenv` and `dly` sliders while the loop plays. In Narsil terms that is:

1. **Cutoff**, swept up through a build and cut down for the breakdown.
2. **Envelope depth**, the "acid" amount (the template sets 7.4 and 5).
3. **Resonance**, nudged up at the same time.
4. **Decay**, shortened to make the line tighter.
5. **Low cut**, raised to remove the low end in the breakdown (the video's "low end removed" moment).

### 1.4 Problems in today's piece

1. **Low cut is not live.** The breakdown gesture is a high-pass sweep. Cutoff is live, Low cut is not.
2. **Resonance is not live**, and its 0 to 50 range is mostly unusable above about 25 on a linear knob.
3. **The envelope time knobs are linear 0 to 4 s.** The useful zone is 5 to 500 ms, the first 12 percent of the knob
   travel. Hardware uses a log taper for time. This is the same problem the log curve already fixed for cutoff.
4. **Labels collide.** "Attack", "Decay", "Sustain" under Filter look like the Amp envelope's. A first-time user cannot tell
   which one they are turning.
5. **"Envelope" does not say what it does.** The 303 says ENV MOD, the Minimoog says Amount of contour. A plain word is
   "Envelope depth", and it should show its unit (octaves).
6. **Missing control:** filter slope or circuit. Strudel has `12db`, `ladder` and `24db`. The acid sound is the ladder.
   (Verify the exact control name before adding it.)
7. **The glossary** says "ringing peak". Shorter and plainer is better.

### 1.5 RECOMMENDATION (Filter)

Diff-style list for `src/core/manifest/pieces/filter.js`. The owner picks which lines to apply.

```
 props:
   cutoff
     label 'Cutoff', min 20, max 20000, curve 'log', default 800        (keep all; it is right)
   resonance
-    { min: 0, max: 50, default: 1 }
+    { min: 0, max: 30, default: 1, live: true }
+    # Strudel's docs go to 50, the Minimoog tops out at 10 (a sine wave). Above 30 is only whistling.
   envelope
-    label 'Envelope', min -9, max 9
+    label 'Envelope depth', min -8, max 8, unit 'oct'
+    # octaves, like Strudel. Keep it two-sided: negative closes the filter on each note.
   filterAttack
-    label 'Attack', min 0, max 4, step 0.01, default 0
+    label 'Env attack', min 0.001, max 2, step 0.001, curve 'log', default 0.005
   filterDecay
-    label 'Decay', min 0, max 4, step 0.01, default 0.2
+    label 'Env decay', min 0.01, max 2, step 0.01, curve 'log', default 0.14, live: true
+    # 0.14 is Strudel's own filter-envelope decay. The 303's only time knob is decay.
   filterSustain
-    label 'Sustain'
+    label 'Env sustain'            (range 0 to 1, default 0: keep)
   lowCut
-    label 'Low cut'
+    label 'Low cut', live: true    # the breakdown gesture
   (new, optional)
+    { name: 'slope', label: 'Slope', method: <verify the control name>, type: 'enum',
+      default: '12db', options: 12db / ladder / 24db }

 macros:
-  ['cutoff', 'resonance', 'envelope']
+  ['cutoff', 'envelope', 'filterDecay']     # 303 order; resonance stays on the XY pad's y axis
 glossary:
-  'Removes part of the sound. Lower the cutoff ... ringing peak ...'
+  'Takes away the high part of the sound. Lower the cutoff to make it darker. Resonance adds a whistle at the cutoff.
+   Envelope depth makes the cutoff jump up on every note and fall back, and Env decay sets how fast it falls.'
```

**The three that matter most:** (1) log curve and shorter ranges on the envelope times; (2) "Envelope depth" in octaves,
with macros cutoff, depth, decay; (3) Low cut and Resonance made live.

---

## 2. Amp envelope

### 2.1 Comparison

| | Narsil today | Strudel | Minimoog (loudness contour) | Roland Juno-106 | Ableton Simpler | Max for Live `live.adsr~` |
| --- | --- | --- | --- | --- | --- | --- |
| Names | Attack, Decay, Sustain, Release | `attack`, `decay`, `sustain`, `release` | Attack time, Decay time, Sustain level (release is a switch, not a knob) | A, D, S, R sliders (Roland Cloud manual: "A Attack time, D Decay time, S Sustain level, R Release time") | Attack, Decay, Sustain, Release on the volume envelope | A, D, S, R |
| Time range | 0 to 4 s, linear, step 0.01 | Floors: attack and decay 1 ms, release 10 ms. Seconds | 10 ms to 10 s (service-manual figure) | Not found in the sources read (hardware sliders; JX-08 uses 0 to 10 and Jupiter-8 uses 0 to 127 on their own scales) | Milliseconds. A tutorial uses 150 ms attack, 10 ms decay, 80 ms release | Milliseconds |
| Sustain | 0 to 1 | 0 to 1, a gain level | 0 to 100 percent of the peak | A level slider | In dB (tutorial: -35 dB) | A level factor |
| Time curve | linear knob | Gain ramps are linear unless set; the filter ramps are exponential | Not stated in the sources read | slider | Not stated | Each segment has a curve from -1 to 1, 0 is linear |
| Defaults | 0.01 / 0.2 / 0.8 / 0.01 | 1 ms / 1 ms / 1 / 10 ms, with the special rules in 2.2 | n/a | n/a | n/a | n/a |
| Shown first | Attack, Decay, Release (macros) | n/a | Attack, Decay, Sustain together | A, D, S, R together | A, D, S, R together | A, D, S, R |

### 2.2 The Strudel rule that explains Narsil's print rule

Strudel does not default the four values independently. The code says: if only the attack is set, sustain is 1. If the
decay is set and sustain is not, sustain becomes 0 and the note dies after the decay. If nothing is set, the note is a
plain on-off block. So `attack(.5)` and `attack(.5).decay(.2)` sound very different. Narsil's rule to print all four
together is right, and the glossary already says so. Keep it.

### 2.3 What a trance performer reaches for

- **Release**, longer for a pad or a vocal wash, short for a tight bass.
- **Attack**, slowly opened up for the riser and the pad.
- **Sustain**, lowered to turn a held saw into a pluck. With the filter, that is the acid sound.
- Decay is mostly set once.

### 2.4 Problems in today's piece

1. **Times are on a linear knob.** 4 s over 1000 positions makes 10 ms hard to hit. Same fix as cutoff.
2. **Default sustain is 0.8**, decay 0.2. Adding the module with no change already shapes the sound (it dips to 80
   percent). A new module should be neutral until touched. Neutral is sustain 1.
3. **Macros leave out Sustain.** Sustain is what turns a pad into a pluck.
4. **The name "Amp envelope"** is what a synth player says. The Minimoog says "loudness contour" and Simpler says
   "Volume". The 0.1 catalogue already uses "Amp envelope", so a rename is the owner's call.
5. **No unit on sustain.** It is a level. Show it as a percent.

### 2.5 RECOMMENDATION (Amp envelope)

```
 props:
   attack
-    min 0, max 4, step 0.01, default 0.01
+    min 0.001, max 4, step 0.001, curve 'log', default 0.005
   decay
-    min 0, max 4, step 0.01, default 0.2
+    min 0.001, max 4, step 0.001, curve 'log', default 0.2
   sustain
-    default 0.8
+    default 1, shown as a percent
+    # neutral: adding the module changes nothing until you move a knob
   release
-    min 0, max 4, step 0.01, default 0.01
+    min 0.01, max 4, step 0.01, curve 'log', default 0.01     # 10 ms is Strudel's floor
 macros:
-  ['attack', 'decay', 'release']
+  ['attack', 'sustain', 'release']
 glossary:
-  'Controls how the volume of each note changes over time. ...'
+  'Shapes how loud each note is from start to end. Attack is how slowly it fades in. Decay and Sustain make it drop
+   to a held level, and Release is how long it rings after the note ends. The four always print together.'
```

**The three that matter most:** (1) log curve on all three times; (2) neutral default, sustain 1; (3) macros attack,
sustain, release.

---

## Sources

Strudel and superdough (read 2026-12-02, current `main` on Codeberg):

- [superdough.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/superdough/superdough.mjs): defaults, filter type list.
- [helpers.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/superdough/helpers.mjs): `getADSRValues` rules, filter envelope math in octaves, `createFilter` defaults.
- [controls.mjs](https://codeberg.org/uzu/strudel/raw/branch/main/packages/core/controls.mjs): control docs for `lpenv`, `lpattack`, `lpdecay`, `lpsustain`, `hpf`.
- [Strudel effects docs](https://strudel.cc/learn/effects/): `lpq` 0 to 50, examples.

Hardware and DAWs:

- Roland TB-03 owner's manual (the 303 layout, unchanged from the original): [TB-03_eng03_W.pdf](https://static.roland.com/assets/media/pdf/TB-03_eng03_W.pdf). The PDF text could not be read directly, so the control names come from Roland's published description of the manual.
- Roland TB-303 software manual: [TB-303-Manual-E.pdf](https://rolandcloud.com/getmedia/b3e2da28-1951-467e-bd79-7aae34481570/TB-303-Manual-E.pdf?ext=.pdf).
- Moog Minimoog operation manual, filter and contour pages: [ManualsLib](https://www.manualslib.com/manual/803163/Moog-Minimoog.html?page=10). The page blocks automated reads. The figures above come from search extracts of the manual and a service-manual spec sheet, so treat the ranges as likely, not exact. Reissue manual: [Minimoog_Model_D_Manual.pdf](https://cdn.inmusicbrands.com/Moog/Model%20D/Minimoog_Model_D_Manual.pdf).
- Teenage Engineering OP-1: [original reference](https://teenage.engineering/guides/op-1/original/reference) and [synthesizer mode](https://teenage.engineering/guides/op-1/original/synthesizer-mode).
- Ableton Live 12 manual, Auto Filter: [Live Audio Effect Reference](https://www.ableton.com/en/live-manual/12/live-audio-effect-reference/).
- Roland Cloud Juno-106 manual (names only): [JUNO-106 Manual E](https://www.rolandcloud.com/getmedia/3d48e0af-afa3-4368-a68b-6d297cab4625/JUNO-106-Manual-E.pdf?ext=.pdf).
- Ableton Simpler, tutorial values: [MusicTech, ADSR in Ableton Live](https://musictech.com/tutorials/adsr-ableton-live/). The official Simpler manual page was not read.
- Max for Live ADSR: [live.adsr~](https://docs.cycling74.com/api/latest/max8/refpages/live.adsr~).

Not checked: Serum's envelope, and the Juno-106's hardware time ranges. A follow-up can add them.
