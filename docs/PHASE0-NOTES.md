# Phase 0 notes (P4: spike page, bus, voice, recorder, gated voice)

Page: `spike/index.html` (Vite entry `/spike/index.html`). Code: `src/engine/{bus,voice,haps,recorder}.js`,
throwaway tree and printer in `src/spike-core/`. Headless check: `spike/check/p4-check.mjs`, run by
`spike/check/run-pod.sh` in a throwaway Playwright pod; screenshots in `spike/check/shots/`.

The check ran on Chromium 1.64 with `--autoplay-policy=no-user-gesture-required --use-fake-ui-for-media-stream
--use-fake-device-for-media-stream`. Everything below marked "headless" is measured from the Web Audio graph, not
heard. Two things need ears on the laptop and are listed at the end.

## Results against the Phase 0 acceptance list

| # | Item | Result | Evidence |
| --- | --- | --- | --- |
| 2 | Selecting Filter outlines exactly its span | pass | The outlined element's text equals the printer's module span: `.lpf(300).lpq(8).lpenv(slider(4, 0, 9)).lpdecay(.12)`. 10 modules, no overlaps. |
| 3 | Knob moves the sound, code number changes, zero evaluations | pass | Evaluation counter 1 before and after; `lpenv` of the next cycle's events read from the running pattern went 4, then 9 (End key), then 0 (Home key); the code text shows `slider(9`. The slider id `slider_114` equals the printer's offset of the value, and `meta.widgets[].from` matched it. |
| 4a | Remove and add Echo while playing | pass | Each is one evaluation (1, 2, 3); code loses and regains `.delaytime(.1875)`; the longest silent run on the master was 0 ms in the baseline and during both edits. |
| 4b | Editing while stopped does not start | pass | After Stop, "Change acid steps" and a remove/add of hats Echo (three evaluations) left `scheduler.started` false, `playing` false and the master at about 2e-7 RMS. The page always calls `evaluate(code, isPlaying)`. |
| 5 | Two tracks, own echo | pass | Orbit 1 delay node: 0.1875 s, feedback 0.4. Orbit 3: 0.25 s, 0.5. Kick orbit has no delay node. Still true 3 s later (every event rewrites the orbit's delay, so one orbit per track is what keeps them apart). |
| 1 | Audio non-silent | pass (headless) | Master RMS up to 0.22. Synths only: there is no sample mirror yet (P3), so "from the local mirror" is not tested. No request left the page's origin. |
| 6 | Tokens flash, waveform, meter | pass (headless) | Up to 7 `is-hit` tokens at once (`4`, `16`, `white`, `8`, `0`, `9`, `sine`, `7`); canvas scope has 3,474 lit pixels; the master `CpStereoMeter` read -6 dBFS peak. Whether the flashes are in time to the eye is not judged. |
| 7 | Microphone | pass (headless), see limits | "Turn on microphone" opens the browser prompt (auto-accepted by the fake-UI flag); input and output pickers list `Fake Default Audio Input`, `Fake Audio Input 1/2`, `Fake Default Audio Output`, ... by name; input level moved from -120 to 0 dBFS with the transport stopped; the bus RMS was 0.27 with the transport stopped, so the voice reaches the scope and meters without the music. |
| 8 | Record ten seconds | pass (headless) | WebM/Opus: voice only (stopped) 4 s, rms 0.093; tracks only (mic off) 4 s, rms 0.117; both 10 s (9.96 s decoded), 320 KB, rms 0.152. All decoded back with `decodeAudioData`. |
| 9 | Gated voice `s("mic")` | works | See below. |
| - | Console | clean | No console errors, no page errors, no foreign requests. |

Screenshots (1366x900): `spike/check/shots/spike-1366x900-light.png`, `spike-1366x900-dark.png`; full-page
versions `spike-1366-full-light.png`, `spike-1366-full-dark.png` (these show the voice panel).

## Not verified here (needs a human at the laptop)

- That the voice is **heard** with echo and reverb in Full mode with headphones, with the music stopped and playing. The graph is
  wired and the bus carries it (and the fake device's beeps are full scale), but the echo and reverb tails were not
  measured separately and the monitor path to the speakers cannot be heard in a pod.
- The output picker: `AudioContext.setSinkId` exists in Chromium and the list is populated, but a real switch of
  device was not exercised. Firefox and Safari would show the "plays through the system output" line.
- Tokens in time with the music, and the 0.2 s knob response, by eye and ear.

## Gated voice experiment (item 9)

`registerSound('mic', onTrigger)` in `src/engine/voice.js` makes `s("mic")` a Strudel sound. The trigger opens a gate (a
GainNode with a 4 ms attack and 30 ms release, held for the event's duration) on the voice's post-compressor tap
and returns it as the sound's source node. Strudel then applies its own envelope, effects, orbit and gain to it.

- **Works.** With the other tracks muted and the monitor Off, `vox: s("mic*8").gain("1 0 1 1 0 1 0 1").orbit(4)` put
  RMS 0.27 on the master (music only; measured on `destinationGain`, before the voice feed). 31 events triggered, 0 errors.
- **Mic off:** the trigger returns `undefined`, superdough skips the event with no error (15 skipped, master 2e-12).
  So a gated voice track in a project with the microphone off is silent and harmless, as 5.4 assumed.
- **Latency:** not measured; a fake device cannot give a round trip. By construction it is the microphone's input
  latency plus the Strudel scheduler's lookahead (about 0.1 to 0.2 s) plus `baseLatency`/`outputLatency` (0.01 s and 0.03 s in
  the pod), because the gate decision is made ahead of time. It is a creative effect, not a way to sing live; that is
  the always-on channel.
- **Caveats found:** (1) the voice's own monitor still plays the dry voice, so with a gated track the owner hears the
  raw voice and the gated copy; the Gated voice piece should tell the owner to set monitor Off or Wet only. (2) The
  gate node is disconnected with a `setTimeout` after the event; a worklet or `webAudioTimeout` would be more exact.
  (3) Plain Strudel throws on `s("mic")` (as in 5.4), so exports must write the track muted. (4) `.bank()` on it was not tried.

## Findings that change the plan or the contracts

1. **The haps hook needs no change to `boot.js`.** `boot({ hooks })` spreads `hooks` after its defaults, so passing
   `defaultOutput: haps.wrapOutput(webaudioOutput)` replaces the output with one that first records
   `hap.context.locations` with the event's audio time (`t`). This is exact (it is the time the sound is scheduled for),
   cheaper than querying the pattern each frame, and it needs no extra Strudel API. 3.8 said "query the scheduler"; the wrapper is better. The
   spike keeps the last second of events and flashes those whose audio time is within the last 140 ms.
2. **Locations are absolute offsets into the evaluated code.** After a knob move the reprinted text can be longer
   (`4` to `4.7`), so each location is mapped through `(nodeId, prop, offset inside the pattern string)` to the
   displayed text. This is the `snapshot.js` idea from 3.7 and worked first time.
3. **Slider id check passed:** `slider_<offset>` equals the printer's offset of the number, confirmed against
   `meta.widgets`. Keep that assertion in the real engine.
4. **The fake input device is full scale.** Chrome's fake microphone beeps at 0 dBFS, which trips the planned
   feedback guard (above -1 dBFS for 500 ms) only if the beep lasts that long; it did not. The guard counts frames,
   so it is tied to the frame rate (30 frames at 60 Hz); the real one should use time.
5. **`CpStereoMeter` and `-Infinity`:** passing `-Infinity` shows "-inf" and the word Clip while the held peak is
   recent; the spike feeds it -120 for silence. Worth asking the design system whether `-Infinity` should read "OK".
6. **Monitor starts Off** until the headphone confirmation is pressed, so the first press of "Turn on microphone" can
   never howl. Pressing Full before confirming is ignored.
7. The voice feeds the bus (scope, meters, recorder) always, and the speakers through a separate monitor path, so
   the recording does not depend on the monitor mode, as 5.2 says.
8. `spike/spike.js` (the P1 engine spike) is no longer loaded: `spike/index.html` is now the P4 page. The P1 code is
   unchanged in the repository if it is wanted back as `spike/p1.html`.
9. Vite warns that `@strudel/*` are both statically and dynamically imported (`INEFFECTIVE_DYNAMIC_IMPORT`). Harmless
   with the current `resolve.dedupe`; the build size of the spike chunk is 0.9 MB.
