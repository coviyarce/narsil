<script setup>
// Phase 0 spike page (P4). Throwaway. Proves, in one rough page: tree -> printer -> OLED with exact module outline
// and flashing mini-notation tokens; a live knob with no evaluation; add/remove Echo with evaluate(code, isPlaying);
// bus (scope, meters, recorder); the always-on voice channel; the gated-voice experiment.
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import {
  CpDisplay, CpStereoMeter, CpTransport, CpKnob, CpButton, CpSelect, CpAlert, CpTag
} from '@coviyarce/covi-pi-1-design'
import { webaudioOutput } from '@strudel/webaudio'
import { getAudioContext, getSuperdoughAudioController } from 'superdough'
import { boot } from '../src/engine/boot.js'
import { setLive } from '../src/engine/live.js'
import { createBus } from '../src/engine/bus.js'
import { createHapTracker } from '../src/engine/haps.js'
import { createRecorder } from '../src/engine/recorder.js'
import { createVoice, registerMicSound } from '../src/engine/voice.js'
import { makeProgram, echoModule, voxTrack } from '../src/spike-core/tree.js'
import { printProgram, moduleSpan, fmt } from '../src/spike-core/printer.js'

const program = reactive(makeProgram())
const printed = shallowRef(printProgram(program))
const selected = ref('acid.filter')
const playing = ref(false)
const recording = ref(false)
const recSeconds = ref(0)
const recording_result = ref(null)
const evals = ref(0)
const errors = ref([])
const depth = ref(4)
const meter = reactive({ l: -120, r: -120 })
const mic = reactive({ db: -120 })
const voiceState = reactive({ status: 'off', message: '', inputs: [], outputs: [], inputId: '', outputId: '', monitor: 'off', canSetSink: false, trackLabel: '' })
const monitorChoice = ref('off')
const needHeadphones = ref(false)
const flashRanges = shallowRef([])
const scopeCanvas = ref(null)
const status = ref('IDLE')

let engine = null
let bus = null
let haps = null
let recorder = null
let voice = null
let micStats = null
let enginePromise = null
// What Strudel last evaluated: text, spans, slider ids, mini-notation token ranges.
let snapshot = null
let pending = null
let raf = 0
let lastMeter = 0

// ---------------------------------------------------------------- engine
function afterEval({ meta }) {
  evals.value++
  const ids = {}
  const widgets = (meta?.widgets || []).filter((w) => w.type === 'slider')
  let matched = 0
  for (const s of pending.sliders) {
    const w = widgets.find((x) => x.from === s.offset)
    if (w) { ids[`${s.nodeId}/${s.prop}`] = `slider_${w.from}`; matched++ }
  }
  snapshot = { ...pending, miniLocations: meta?.miniLocations || [], ids, widgetsMatched: matched === pending.sliders.length }
}

function ensureEngine() {
  enginePromise ??= (async () => {
    const ctx = getAudioContext()
    haps = createHapTracker(ctx)
    engine = await boot({
      // Local mirror on storage host (dist/samples is a symlink to it, see npm run publish). Fails soft if absent.
      sampleMaps: ['/samples/uzu-drumkit/strudel.json'],
      hooks: {
        afterEval,
        onEvalError: (e) => { errors.value.push(String(e?.message || e)); status.value = 'ERROR' },
        defaultOutput: haps.wrapOutput(webaudioOutput)
      }
    })
    bus = createBus({ audioContext: ctx, getMaster: engine.master })
    bus.ensure()
    recorder = createRecorder(bus.recordStream)
    voice = createVoice({ audioContext: ctx, bus, onChange: (s) => Object.assign(voiceState, s) })
    voice.setMonitor('off') // Full needs the one-time headphone confirmation first
    micStats = registerMicSound(voice, ctx)
    loop()
    return engine
  })()
  return enginePromise
}

// Structure change: print, then evaluate(code, isPlaying). Never starts playback by itself.
async function commit() {
  printed.value = printProgram(program)
  if (!engine) return // nothing evaluated yet; the first Play evaluates this text
  bus.ensure()
  pending = printed.value
  await engine.evaluate(printed.value.code, playing.value)
}

async function setPlaying(on) {
  await ensureEngine()
  if (on) {
    bus.ensure()
    pending = printed.value
    await engine.evaluate(printed.value.code, true)
    playing.value = true
    status.value = 'PLAYING'
  } else {
    engine.stop()
    playing.value = false
    status.value = 'STOPPED'
  }
}

// ---------------------------------------------------------------- edits
const track = (id) => program.tracks.find((t) => t.id === id)
const hasEcho = (id) => track(id).modules.some((m) => m.type === 'Echo')
const echoDefaults = { acid: [0.1875, 0.4], hats: [0.25, 0.5] }
function toggleEcho(id) {
  const t = track(id)
  const i = t.modules.findIndex((m) => m.type === 'Echo')
  if (i >= 0) {
    if (selected.value === t.modules[i].id) selected.value = `${id}.mixer`
    t.modules.splice(i, 1)
  } else {
    const at = t.modules.findIndex((m) => m.type === 'Mixer')
    t.modules.splice(at, 0, echoModule(`${id}.echo`, ...echoDefaults[id]))
  }
  return commit()
}
function toggleMute(id) { const t = track(id); t.muted = !t.muted; return commit() }
function toggleSteps() {
  const p = track('acid').modules[0].props[0]
  p.value = p.value.endsWith('*16') ? '<0 4 0 9 7>*8' : '<0 4 0 9 7>*16'
  return commit()
}
function toggleVox() {
  const i = program.tracks.findIndex((t) => t.id === 'vox')
  if (i >= 0) program.tracks.splice(i, 1)
  else program.tracks.push(voxTrack())
  return commit()
}
function onDepth(v) {
  depth.value = v
  const p = track('acid').modules.find((m) => m.type === 'Filter').props.find((x) => x.name === 'lpenv')
  p.value = v
  printed.value = printProgram(program) // display only; the running pattern reads the live store
  const id = snapshot?.ids['acid.filter/lpenv']
  if (id) setLive(id, v)
}

// ---------------------------------------------------------------- recorder, voice
async function onRecording(on) {
  await ensureEngine()
  if (on) {
    recording_result.value = null
    recorder.start()
    recording.value = true
  } else if (recording.value) {
    recording.value = false
    recording_result.value = await recorder.stop()
  }
}
async function micOn() { await ensureEngine(); await voice.enable(); if (voice.state.status === 'on') needHeadphones.value = true }
function confirmHeadphones() { needHeadphones.value = false; monitorChoice.value = 'full'; voice.acknowledgeHeadphones(); voice.setMonitor('full') }
function onMonitor(v) {
  if (v === 'full' && needHeadphones.value) return
  monitorChoice.value = v
  voice.setMonitor(v)
}
const micOff = () => voice.disable()
const onInput = (id) => voice.setInput(id)
const onOutput = (id) => voice.setOutput(id)
const echoTime = ref(0.3)
const echoLevel = ref(0.5)
const spaceLevel = ref(0.4)
const vset = (param, ref_, v) => { ref_.value = v; voice.set(param, v) }

// ---------------------------------------------------------------- frame loop: tokens, scope, meters
function mapFlashes() {
  if (!snapshot) return []
  const out = []
  for (const r of haps.active()) {
    const lit = snapshot.spans.find((s) => s.kind === 'pattern' && s.from <= r.start && r.start < s.to)
    if (!lit) continue
    const disp = printed.value.spans.find((s) => s.kind === 'pattern' && s.nodeId === lit.nodeId && s.prop === lit.prop)
    if (disp) out.push({ start: disp.from + (r.start - lit.from), end: disp.from + (r.end - lit.from) })
  }
  return out
}

function drawScope() {
  const c = scopeCanvas.value
  if (!c || !bus) return
  const g = c.getContext('2d')
  const w = c.width
  const h = c.height
  const css = getComputedStyle(c)
  g.clearRect(0, 0, w, h)
  g.strokeStyle = css.getPropertyValue('--cp-green-graphic').trim() || '#6f6'
  g.lineWidth = 2
  g.beginPath()
  const data = bus.scope()
  const step = data.length / w
  for (let x = 0; x < w; x++) {
    const y = h / 2 - data[Math.floor(x * step)] * (h / 2) * 0.95
    x ? g.lineTo(x, y) : g.moveTo(x, y)
  }
  g.stroke()
}

function loop(now = 0) {
  raf = requestAnimationFrame(loop)
  if (!bus) return
  const f = mapFlashes()
  const key = f.map((r) => r.start).join(',')
  if (key !== flashKey) { flashKey = key; flashRanges.value = f }
  drawScope()
  if (now - lastMeter > 33) {
    lastMeter = now
    const m = bus.meters()
    const fin = (x) => (Number.isFinite(x) ? x : -120) // the meter wants a number, not -Infinity
    meter.l = fin(m.l.peak)
    meter.r = fin(m.r.peak)
    mic.db = fin(voice.state.status === 'on' ? voice.inputDb() : -Infinity)
    if (recording.value) recSeconds.value = recorder.seconds
  }
}
let flashKey = ''

// ---------------------------------------------------------------- code view
const tokenRe = /(_?[a-z][a-z0-9]*(?=:))|("[^"]*")|('[^']*')|(-?\d*\.?\d+)|(\.[a-zA-Z]+)|(setcpm|slider)/g
const classes = computed(() => {
  const code = printed.value.code
  const out = new Array(code.length).fill('')
  const kinds = ['', 'label', 'str', 'name', 'num', 'fx', 'fn']
  for (const m of code.matchAll(tokenRe)) {
    const k = kinds[m.slice(1).findIndex((x) => x !== undefined) + 1]
    for (let i = m.index; i < m.index + m[0].length; i++) out[i] = k
  }
  return out
})

const selSpan = computed(() => moduleSpan(printed.value.spans, selected.value))
const view = computed(() => {
  const code = printed.value.code
  const cuts = new Set([0, code.length])
  const sel = selSpan.value
  if (sel) { cuts.add(sel.from); cuts.add(sel.to) }
  for (const f of flashRanges.value) { cuts.add(f.start); cuts.add(Math.min(f.end, code.length)) }
  const cls = classes.value
  for (let i = 1; i < code.length; i++) if (cls[i] !== cls[i - 1]) cuts.add(i)
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') { cuts.add(i); cuts.add(i + 1) }
  const pts = [...cuts].sort((a, b) => a - b)
  const segs = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    segs.push({
      key: a, text: code.slice(a, b), cls: cls[a],
      hit: flashRanges.value.some((f) => f.start <= a && b <= f.end),
      sel: !!sel && a >= sel.from && b <= sel.to
    })
  }
  const first = segs.findIndex((s) => s.sel)
  const last = segs.findLastIndex((s) => s.sel)
  return first < 0
    ? { pre: segs, mid: [], post: [] }
    : { pre: segs.slice(0, first), mid: segs.slice(first, last + 1), post: segs.slice(last + 1) }
})

const statusValue = computed(() => `${status.value} ${program.tempo} BPM`)
const statusAside = computed(() => `evals ${evals.value}`)
const tapeText = computed(() => `${Math.floor(recSeconds.value / 60)}:${String(Math.floor(recSeconds.value % 60)).padStart(2, '0')}`)
const inputOptions = computed(() => voiceState.inputs.map((d) => ({ value: d.id, label: d.label })))
const outputOptions = computed(() => voiceState.outputs.map((d) => ({ value: d.id, label: d.label })))
const monitorOptions = [{ value: 'off', label: 'Off' }, { value: 'wet', label: 'Wet only' }, { value: 'full', label: 'Full' }]

onMounted(() => {
  window.__spike = {
    program, get printed() { return printed.value }, get snapshot() { return snapshot },
    get evals() { return evals.value }, get errors() { return errors.value }, get playing() { return playing.value },
    get bus() { return bus }, get voice() { return voice }, get micStats() { return micStats }, get engine() { return engine },
    get recording() { return recording_result.value },
    get liveId() { return snapshot?.ids['acid.filter/lpenv'] },
    controller: () => getSuperdoughAudioController(),
    /** lpenv values of the acid events in the next cycle, read from the running pattern. */
    peekLpenv: () => engine.repl.state.pattern.queryArc(0, 1).filter((h) => h.value.orbit === 1).map((h) => h.value.lpenv),
    selectModule: (id) => { selected.value = id },
    ensureEngine, setPlaying, commit, toggleEcho, toggleSteps, toggleVox, toggleMute, onDepth, onRecording, micOn, confirmHeadphones, onMonitor,
    fmt
  }
})
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <main class="spike">
    <header class="spike__head">
      <p class="spike__eyebrow">Narsil · Phase 0 spike (P4)</p>
      <h1>Tree, code, live knob, bus, voice</h1>
    </header>

    <div class="spike__grid">
      <section class="spike__code" aria-label="Code read-out">
        <figure class="oled" aria-label="Generated Strudel code">
          <figcaption class="oled__head"><span>Code</span><span>{{ status }} · evals {{ evals }}</span></figcaption>
          <pre class="oled__code" data-testid="code"><template v-for="s in view.pre" :key="s.key"><span :class="[s.cls && 'k-' + s.cls, s.hit && 'is-hit']">{{ s.text }}</span></template><mark v-if="view.mid.length" class="oled__sel" data-testid="sel"><template v-for="s in view.mid" :key="s.key"><span :class="[s.cls && 'k-' + s.cls, s.hit && 'is-hit']">{{ s.text }}</span></template></mark><template v-for="s in view.post" :key="s.key"><span :class="[s.cls && 'k-' + s.cls, s.hit && 'is-hit']">{{ s.text }}</span></template></pre>
          <canvas ref="scopeCanvas" class="oled__scope" width="900" height="110" aria-hidden="true"></canvas>
        </figure>
        <div class="spike__meters">
          <CpStereoMeter label="Master" :left="meter.l" :right="meter.r" />
          <CpStereoMeter label="Mic" :left="mic.db" :right="mic.db" />
        </div>
      </section>

      <section class="spike__side" aria-label="Controls">
        <CpDisplay label="Status" :value="statusValue" :description="`${statusValue}, ${statusAside}`" live>
          <template #aside>{{ statusAside }}</template>
        </CpDisplay>
        <CpTransport
          :playing="playing" :recording="recording" label="Transport"
          @update:playing="setPlaying" @update:recording="onRecording" @stop="setPlaying(false)"
        />
        <p v-if="recording" class="note">Recording {{ tapeText }}</p>
        <p v-if="recording_result" class="note">
          <a data-testid="download" :href="recording_result.url" :download="`narsil-spike.${recording_result.ext}`">Download {{ recording_result.ext }} ({{ Math.round(recording_result.blob.size / 1024) }} KB, {{ recording_result.seconds.toFixed(1) }} s)</a>
        </p>

        <div class="knobrow">
          <CpKnob :model-value="depth" label="Filter depth" :min="0" :max="9" :step="0.1" color="blue" :format="(v) => fmt(Number(v).toFixed(1))" @update:model-value="onDepth" />
        </div>
        <p class="note">Knob writes the live slider. Evaluations so far: <strong data-testid="evals">{{ evals }}</strong></p>

        <h2 class="h">Tree</h2>
        <ul class="tree">
          <li v-for="t in program.tracks" :key="t.id">
            <div class="tree__track">
              <strong>{{ t.label }}</strong> <CpTag>orbit {{ t.orbit }}</CpTag>
              <CpButton size="sm" variant="tertiary" :data-testid="`mute-${t.id}`" @click="toggleMute(t.id)">{{ t.muted ? 'Unmute' : 'Mute' }}</CpButton>
              <CpButton v-if="t.id !== 'kick' && t.id !== 'vox'" size="sm" variant="secondary" :data-testid="`echo-${t.id}`" @click="toggleEcho(t.id)">{{ hasEcho(t.id) ? 'Remove Echo' : 'Add Echo' }}</CpButton>
            </div>
            <ul>
              <li v-for="m in t.modules" :key="m.id">
                <button type="button" class="tree__mod" :data-testid="`mod-${m.id}`" :aria-pressed="selected === m.id" @click="selected = m.id">{{ m.type }}</button>
              </li>
            </ul>
          </li>
        </ul>
        <div class="row">
          <CpButton size="sm" data-testid="steps" @click="toggleSteps">Change acid steps</CpButton>
          <CpButton size="sm" data-testid="vox" @click="toggleVox">{{ program.tracks.some((t) => t.id === 'vox') ? 'Remove gated voice' : 'Add gated voice (s("mic"))' }}</CpButton>
        </div>
      </section>
    </div>

    <section class="mic" aria-label="Voice">
      <h2 class="h">Voice</h2>
      <div class="row">
        <CpButton v-if="voiceState.status !== 'on'" variant="primary" data-testid="mic-on" :loading="voiceState.status === 'asking'" loading-label="Waiting for permission" @click="micOn">Turn on microphone</CpButton>
        <CpButton v-else data-testid="mic-off" @click="micOff">Turn off microphone</CpButton>
        <CpTag>{{ voiceState.status }}</CpTag>
      </div>
      <CpAlert v-if="voiceState.status === 'blocked'" tone="danger" title="Microphone blocked" live="alert">{{ voiceState.message }}</CpAlert>
      <CpAlert v-else-if="voiceState.message" tone="info" live="status">{{ voiceState.message }}</CpAlert>
      <CpAlert v-if="needHeadphones && voiceState.status === 'on'" tone="warning" title="Use headphones">
        With speakers the microphone hears itself and howls.
        <template #action><CpButton size="sm" data-testid="headphones" @click="confirmHeadphones">I am wearing headphones</CpButton></template>
      </CpAlert>
      <div v-if="voiceState.status === 'on'" class="row row--end">
        <CpSelect label="Input" :model-value="voiceState.inputId" :options="inputOptions" @update:model-value="onInput" />
        <CpSelect v-if="voiceState.canSetSink" label="Output" :model-value="voiceState.outputId" :options="outputOptions" placeholder="System default" @update:model-value="onOutput" />
        <p v-else class="note">This browser plays through the system output.</p>
        <CpSelect label="Monitor" :model-value="monitorChoice" :options="monitorOptions" @update:model-value="onMonitor" />
        <CpKnob :model-value="echoTime" label="Echo time" :min="0.05" :max="0.8" :step="0.01" size="sm" :format="(v) => `${Number(v).toFixed(2)} s`" @update:model-value="(v) => vset('echoTime', echoTime, v)" />
        <CpKnob :model-value="echoLevel" label="Echo" :min="0" :max="1" :step="0.01" size="sm" :format="(v) => Number(v).toFixed(2)" @update:model-value="(v) => vset('echo', echoLevel, v)" />
        <CpKnob :model-value="spaceLevel" label="Space" :min="0" :max="1" :step="0.01" size="sm" :format="(v) => Number(v).toFixed(2)" @update:model-value="(v) => vset('space', spaceLevel, v)" />
      </div>
    </section>
  </main>
</template>

<style>
body { margin: 0; background: var(--cp-bg, Canvas); color: var(--cp-ink, CanvasText); }
.spike { max-width: 1180px; margin: 0 auto; padding: var(--cp-space-6) var(--cp-space-4); display: grid; gap: var(--cp-space-6); }
.spike__eyebrow { font-family: var(--cp-font-mono); font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--cp-ink-muted); margin: 0 0 var(--cp-space-2); }
.spike h1 { margin: 0; font-size: 1.8rem; }
.spike__grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr); gap: var(--cp-space-4); align-items: start; }
.spike__code, .spike__side { display: grid; gap: var(--cp-space-4); min-width: 0; }
.spike__meters { display: grid; grid-template-columns: 1fr 1fr; gap: var(--cp-space-4); }
.h { font-size: 1rem; margin: var(--cp-space-2) 0 0; }
.note { margin: 0; color: var(--cp-ink-muted); font-size: 0.875rem; }
.row { display: flex; flex-wrap: wrap; gap: var(--cp-space-3); align-items: center; }
.row--end { align-items: end; }
.knobrow { display: flex; gap: var(--cp-space-4); }
.mic { display: grid; gap: var(--cp-space-4); }

.oled { margin: 0; background: var(--cp-oled-glare), var(--cp-oled); color: var(--cp-oled-ink); border-radius: var(--cp-radius-oled); box-shadow: var(--cp-oled-bevel), var(--cp-oled-bevel-shadow); padding: var(--cp-space-3) var(--cp-space-4) var(--cp-space-4); font-family: var(--cp-font-mono); }
.oled__head { display: flex; justify-content: space-between; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--cp-oled-dim); border-bottom: 1px solid var(--cp-oled-line); padding-bottom: var(--cp-space-2); margin-bottom: var(--cp-space-2); }
.oled__code { margin: 0; font-size: 13px; line-height: 1.8; white-space: pre; overflow-x: auto; font-family: inherit; }
.oled__scope { width: 100%; height: 72px; display: block; margin-top: var(--cp-space-3); border-top: 1px solid var(--cp-oled-line); color: var(--cp-oled-ink); }
.oled__sel { background: transparent; color: inherit; outline: 2px solid var(--cp-blue-graphic); outline-offset: 2px; border-radius: 3px; }
.k-label { color: var(--cp-oled-ink); font-weight: 700; }
.k-str { color: var(--cp-green-graphic); }
.k-name { color: var(--cp-oled-dim); }
.k-num { color: var(--cp-orange-graphic); }
.k-fx { color: var(--cp-blue-graphic); }
.k-fn { color: var(--cp-oled-ink); }
.is-hit { background: var(--cp-green-graphic); color: var(--cp-oled); border-radius: 2px; }

.tree, .tree ul { list-style: none; margin: 0; padding: 0; }
.tree > li { margin-bottom: var(--cp-space-3); }
.tree__track { display: flex; flex-wrap: wrap; gap: var(--cp-space-2); align-items: center; }
.tree ul { display: flex; flex-wrap: wrap; gap: var(--cp-space-2); margin-top: var(--cp-space-1); }
.tree__mod { font: inherit; font-size: 0.8125rem; padding: 4px 10px; border-radius: var(--cp-radius-md, 8px); border: 1px solid var(--cp-ink-faint); background: transparent; color: inherit; cursor: pointer; min-height: 32px; }
.tree__mod[aria-pressed='true'] { border-color: var(--cp-blue-graphic); outline: 2px solid var(--cp-blue-graphic); outline-offset: 1px; }

@media (max-width: 820px) { .spike__grid { grid-template-columns: 1fr; } }
</style>
