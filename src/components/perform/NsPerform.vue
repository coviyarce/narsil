<script setup>
// Perform (PLAN 4.5): the bar of live gestures. It owns no state: every control is a binding to the store (the tree)
// or the engine. Transport (play, stop, record, with the take offered as a download), tempo, the knobs pinned from the
// Inspector, the DJ filter on the Master, Kill kick, Riser and DROP, and the Next bar switch.
// R, P and S work while the focus is anywhere in this bar (CpTransport has them on its own keys already).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { CpChassis, CpEncoder, CpKey, CpKnob, CpLink, CpSwitch, CpTapeCounter, CpTransport } from '@coviyarce/covi-pi-1-design'
import { findNode, tracksOf } from '../../core/tree/index.js'
import { POSITIONS, formatValue, posToValue, valueToPos } from '../props/curve.js'

const props = defineProps({
  /** The store: program (a ref), state, manifest, canRiser, setProp, beginDrag, endDrag, commit, play, stop, killKick, riser, drop, setNextBar. */
  store: { type: Object, required: true },
  engine: { type: Object, required: true },
  /** Defaults to store.manifest. */
  manifest: { type: Object, default: undefined },
  /** Recording state, shared with the screen (v-model:recording). */
  recording: { type: Boolean, default: false }
})
const emit = defineEmits(['update:recording'])

const store = props.store
const mf = computed(() => props.manifest ?? store.manifest)
const program = computed(() => store.program.value)
const uid = Math.random().toString(36).slice(2, 8)

// ---------------------------------------------------------------- status line

const status = ref('')
let flip = false
/** Polite status; a zero-width mark makes the same words announce again. */
function say(text) {
  flip = !flip
  status.value = text + (flip ? '' : '​')
}
const failure = (e) => String(e?.message ?? e)

// ---------------------------------------------------------------- transport and recording

const playing = computed(() => store.state.playing)
const elapsed = ref(0) // seconds since Play, for the transport's clock
const recSeconds = ref(0)
let clock = 0
let recStart = 0
function tick() {
  const now = performance.now()
  if (playing.value) elapsed.value += 0.25
  if (props.recording) recSeconds.value = (now - recStart) / 1000
}
clock = /** @type {any} */ (setInterval(tick, 250))
watch(playing, (on) => { if (on) elapsed.value = 0 })
onBeforeUnmount(() => {
  clearInterval(clock)
  if (take.value) URL.revokeObjectURL(take.value.url)
})

async function setPlaying(on) {
  if (on === playing.value) return
  try {
    if (on) await store.play()
    else store.stop()
  } catch (e) {
    say(`Could not start: ${failure(e)}`)
  }
}

/** @type {import('vue').Ref<{ url: string, name: string } | null>} */
const take = ref(null)
const two = (n) => String(n).padStart(2, '0')
function takeName(ext) {
  const d = new Date()
  return `narsil-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.${ext}`
}

async function setRecording(on) {
  if (on === props.recording) return
  const engine = props.engine
  try {
    if (on) {
      await engine.boot() // recording the output needs the audio graph
      engine.startRecording()
      recStart = performance.now()
      recSeconds.value = 0
      emit('update:recording', true)
      say('Recording.')
    } else {
      emit('update:recording', false)
      const blob = await engine.stopRecording()
      if (take.value) URL.revokeObjectURL(take.value.url)
      take.value = { url: URL.createObjectURL(blob), name: takeName(engine.recordingExtension()) }
      say(`Recording saved as ${take.value.name}. Use the download link.`)
    }
  } catch (e) {
    emit('update:recording', false)
    say(`Recording failed: ${failure(e)}`)
  }
}

/** R, P and S anywhere in the bar, except on the transport's own keys (they handle it) and in fields. */
function onKeydown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
  const t = /** @type {HTMLElement} */ (e.target)
  if (t?.closest?.('.cp-transport__bar, input, textarea, select, [contenteditable]')) return
  const k = e.key.toLowerCase()
  if (k === 'p') setPlaying(!playing.value)
  else if (k === 's') {
    setPlaying(false)
    setRecording(false)
  } else if (k === 'r') setRecording(!props.recording)
  else return
  e.preventDefault()
}

// ---------------------------------------------------------------- tempo

const tempo = computed(() => program.value.children.find((c) => c.type === 'tempo'))
let tempoTimer = 0
function setBpm(v) {
  const t = tempo.value
  if (!t) return
  const bpm = Math.min(300, Math.max(40, Math.round(v)))
  const r = store.setProp(t.id, 'bpm', { t: 'num', v: bpm }, { coalesce: true })
  if (r.refused && r.refused !== 'Nothing changed.') say(r.refused)
  // A run of turns is one undo step: close it when the turning stops.
  clearTimeout(tempoTimer)
  tempoTimer = /** @type {any} */ (setTimeout(() => store.commit(), 500))
}
onBeforeUnmount(() => clearTimeout(tempoTimer))

// ---------------------------------------------------------------- number knobs: pinned ones and the DJ filter

let dragging = false
function endDrag() {
  if (!dragging) return
  dragging = false
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  store.endDrag()
}
/** One drag is one undo step (the same rule as the Inspector's knob). */
function beginDrag(event) {
  if (dragging || (event.button ?? 0) > 0) return
  dragging = true
  store.beginDrag()
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}
onBeforeUnmount(endDrag)

const isDjf = (nodeId, prop) => program.value.children.some((c) => c.type === 'master' && c.id === nodeId) && prop === 'djf'

/** The pinned knobs, in pin order. The Master's DJ filter has its own knob, so its pin is not repeated. */
const pins = computed(() =>
  program.value.meta.pinned.flatMap((pin) => {
    if (isDjf(pin.nodeId, pin.prop)) return []
    const found = findNode(program.value, pin.nodeId, mf.value)
    if (!found || found.node.type !== 'piece') return []
    const piece = mf.value.byId(found.node.piece)
    const def = piece?.props.find((p) => p.name === pin.prop)
    if (!def || def.type !== 'number') return []
    const value = found.node.props?.[pin.prop]
    const range = { min: def.min ?? 0, max: def.max ?? 1, step: def.step, curve: def.curve, unit: def.unit }
    const v = Number.isFinite(value?.v) ? value.v : (def.default ?? range.min)
    return [{ key: `${pin.nodeId}:${pin.prop}`, nodeId: pin.nodeId, prop: pin.prop, label: `${piece.label} ${def.label.toLowerCase()}`, range, value, v }]
  })
)

/** The knob runs on 0..1000 positions; one key press moves at least one step of the property (or one position). */
function knobStep(range) {
  const span = range.max - range.min
  return range.step && range.curve !== 'log' && span > 0 ? Math.max(1, Math.round((POSITIONS * range.step) / span)) : 1
}

function writePin(pin, position) {
  const v = posToValue(position, pin.range)
  if (v === pin.v) return
  // A live number stays live (written to the slider, no evaluation); a plain number is rewritten as it is.
  const value = pin.value?.t === 'live' ? { t: 'live', v, min: pin.value.min ?? pin.range.min, max: pin.value.max ?? pin.range.max } : { t: 'num', v }
  const r = store.setProp(pin.nodeId, pin.prop, value, { coalesce: dragging })
  if (r.refused && r.refused !== 'Nothing changed.') say(r.refused)
}

const master = computed(() => program.value.children.find((c) => c.type === 'master'))
const djf = computed(() => {
  const v = master.value?.props?.djf?.v
  return Number.isFinite(v) ? v : 0.5
})
function writeDjf(v) {
  const m = master.value
  if (!m || v === djf.value) return
  const r = store.setProp(m.id, 'djf', { t: 'live', v, min: 0, max: 1 }, { coalesce: dragging })
  if (r.refused && r.refused !== 'Nothing changed.') say(r.refused)
}
/** Under half is a low-pass, over half a high-pass; the middle is off. */
function djfText(v) {
  if (Math.abs(v - 0.5) < 0.005) return 'Off'
  const pct = Math.round(Math.abs(v - 0.5) * 200)
  return v < 0.5 ? `Low-pass ${pct}%` : `High-pass ${pct}%`
}

// ---------------------------------------------------------------- Kill kick, Riser, DROP, Next bar

const tracks = computed(() => tracksOf(program.value))
const kicks = computed(() => tracks.value.filter((t) => (program.value.meta.tags[t.id] ?? []).includes('kick')))
const kickReason = computed(() => {
  if (!kicks.value.length) return 'No track is tagged as a kick in this project.'
  if (kicks.value.every((t) => t.state === 'mute')) return 'The kick is already out. DROP brings it back.'
  return ''
})
const riserTrack = computed(() => tracks.value.find((t) => t.label === 'riser' || (program.value.meta.tags[t.id] ?? []).includes('riser')))
const riserOn = computed(() => !!riserTrack.value && riserTrack.value.state !== 'mute')
const riserReason = computed(() => (store.canRiser.value ? '' : 'This project has no riser track.'))
const djReason = computed(() => (master.value ? '' : 'This project has no Master to put the DJ filter on.'))
const reasons = computed(() => [
  kickReason.value && `Kill kick: ${kickReason.value}`,
  riserReason.value && `Riser: ${riserReason.value}`,
  djReason.value && `DJ filter: ${djReason.value}`
].filter(Boolean))

function run(result, done) {
  if (result?.refused) say(result.refused)
  else if (done) say(done)
}
const killKick = () => run(store.killKick(), store.state.nextBar || playing.value ? 'Kick out at the next bar.' : 'Kick out.')
const toggleRiser = (on) => run(store.riser(on), on ? 'Riser in at the next bar.' : 'Riser out at the next bar.')
const drop = () => run(store.drop(), 'DROP at the next bar.')
</script>

<template>
  <CpChassis as="section" label="Perform" class="ns-perform" @keydown="onKeydown">
    <div class="ns-perform__row">
      <h2 class="ns-perform__title">Perform</h2>
      <CpTransport
        :playing="playing"
        :recording="recording"
        :position="elapsed"
        @update:playing="setPlaying"
        @update:recording="setRecording"
      />
      <div v-if="recording" class="ns-perform__tape">
        <CpTapeCounter label="Recording time" :seconds="recSeconds" running timer :duration="600" />
      </div>
      <CpEncoder
        v-if="tempo"
        label="BPM"
        :model-value="tempo.bpm"
        :step="1"
        :big-step="10"
        :format="(v) => String(Math.round(v))"
        color="blue"
        @update:model-value="setBpm"
      />
      <div class="ns-perform__pins" data-testid="pins" @pointerdown.capture="beginDrag">
        <CpKnob
          v-for="pin in pins"
          :key="pin.key"
          :label="pin.label"
          size="sm"
          :min="0"
          :max="POSITIONS"
          :step="knobStep(pin.range)"
          :model-value="Math.round(valueToPos(pin.v, pin.range))"
          :format="(p) => formatValue(p === Math.round(valueToPos(pin.v, pin.range)) ? pin.v : posToValue(p, pin.range), pin.range)"
          @update:model-value="writePin(pin, $event)"
        />
        <p v-if="!pins.length" class="ns-perform__empty">No pinned knobs. Pin one from the Inspector.</p>
      </div>
      <div @pointerdown.capture="beginDrag">
        <CpKnob
          label="DJ filter"
          :model-value="djf"
          :min="0"
          :max="1"
          :step="0.01"
          :format="djfText"
          :disabled="!master"
          @update:model-value="writeDjf"
        />
      </div>
      <div class="ns-perform__group">
        <CpKey label="Kill kick" :disabled="!!kickReason" :disabled-reason-id="`ns-perform-${uid}-kick`" @press="killKick" />
        <CpKey
          label="Riser"
          toggle
          :model-value="riserOn"
          :disabled="!!riserReason"
          :disabled-reason-id="`ns-perform-${uid}-riser`"
          @update:model-value="toggleRiser"
        />
        <CpKey label="DROP" @press="drop" />
      </div>
      <CpSwitch :model-value="store.state.nextBar" label="Next bar" @update:model-value="store.setNextBar" />
      <CpLink v-if="take" :href="take.url" :download="take.name" class="ns-perform__take">Download {{ take.name }}</CpLink>
    </div>
    <span v-if="kickReason" :id="`ns-perform-${uid}-kick`" class="ns-sr-only">{{ kickReason }}</span>
    <span v-if="riserReason" :id="`ns-perform-${uid}-riser`" class="ns-sr-only">{{ riserReason }}</span>
    <p v-if="reasons.length" class="ns-perform__reason">{{ reasons.join(' ') }}</p>
    <p class="ns-perform__status" role="status" aria-live="polite">{{ status }}</p>
  </CpChassis>
</template>
