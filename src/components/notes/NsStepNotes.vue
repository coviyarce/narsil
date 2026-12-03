<script setup>
// The step-note editor (PLAN 3.9, pulled forward from 0.2): a Notes track's melody as a grid, one note per step, with
// the notes of the track's key as rows (named like G3, Bb3) and a piano under it. Click a cell to put that note on that
// step; click it again to make the step a rest. Press a piano key and the note is heard and, when a step is selected,
// written there, and the selection moves to the next step, like the step entry of a hardware sequencer.
// Every edit is one setProp of a mini-notation Value of degrees ("0 ~ 3 ~ 7 ~ 5 ~"), so each one is one undo step.
// Keyboard (focus in the grid): arrows move the step and the note, Home and End the first and last step, Enter or
// Space put the note under the cursor (again to clear it), Delete clears, Escape leaves step entry, and the computer
// keys A W S E D F T G Y H U J K O L P ; ' play and enter the notes of the piano.
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, unref, watch } from 'vue'
import { CpPiano, CpSegmentedControl, CpSelect, CpSwitch } from '@coviyarce/covi-pi-1-design'
import manifestDefault from '../../core/manifest/index.js'
import { print } from '../../core/print/index.js'
import { findNode, setProp } from '../../core/tree/index.js'
import { BASE_OCTAVE, inScale, noteToDegree, parseKey } from '../props/degrees.js'
import {
  BAR_CHOICES, LOW_MIDI, STEP_CHOICES, emptyModel, nameOfDegree, parseNotes, playheadStep, printNotes,
  resizeBars, resizeSteps, rowsFor, setCell, toggleCell
} from './notesModel.js'

const props = defineProps({
  /** The manifest property. */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'mini', src }) or undefined at the default. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch, and optionally program, manifest and engine. */
  store: { type: Object, required: true },
  /** Where playheads() comes from; defaults to store.engine. */
  engine: { type: Object, default: undefined }
})

const FALLBACK_KEY = 'g:minor'
/** The piano's computer keys, in pitch order from its first key (what CpPiano prints on the keys). */
const KEYMAP = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';', "'"]

const uid = Math.random().toString(36).slice(2, 8)
const label = computed(() => props.prop.label)
const mf = computed(() => props.store.manifest ?? manifestDefault)
const programNow = () => unref(props.store.program)

// ---------------------------------------------------------------- the model

const src = computed(() => (props.value?.t === 'mini' ? props.value.src : String(props.prop.default ?? '')))
const parsed = computed(() => parseNotes(src.value))
const model = computed(() => (parsed.value.ok ? parsed.value.model : emptyModel()))
const total = computed(() => model.value.cells.length)

// ---------------------------------------------------------------- the key and the rows

/** The key of the track this pattern is in: the Key property of the track's first piece, else the manifest default. */
const keyText = computed(() => {
  const program = programNow()
  const found = program ? findNode(program, props.nodeId, mf.value) : undefined
  const head = found?.track?.chain?.head
  const v = head?.props?.key
  if (v && v.t === 'name' && typeof v.v === 'string') return v.v
  const def = head?.type === 'piece' ? mf.value.byId(head.piece)?.props.find((p) => p.name === 'key')?.default : undefined
  return typeof def === 'string' ? def : FALLBACK_KEY
})
const key = computed(() => parseKey(keyText.value))
const keyLabel = computed(() => key.value?.label ?? keyText.value)

const showAll = ref(false)
const rows = computed(() => rowsFor(key.value, model.value.cells, showAll.value))
const rowOf = (degree) => rows.value.findIndex((r) => r.degree === degree)

// ---------------------------------------------------------------- the cursor and the step entry

const cursor = ref({ step: 0, row: 0 })
/** Is step entry on: a step is selected, and piano keys write to it. */
const entering = ref(false)
const bar = ref(0)
const barShown = computed(() => Math.min(bar.value, model.value.bars - 1))
const first = computed(() => barShown.value * model.value.perBar)
const stepIds = computed(() => Array.from({ length: model.value.perBar }, (_, i) => first.value + i))

const status = ref('')
const error = ref('')

// Keep the cursor inside the grid when the grid changes under it (undo, fewer bars, another key).
watch([total, () => rows.value.length], () => {
  cursor.value = {
    step: Math.min(cursor.value.step, Math.max(0, total.value - 1)),
    row: Math.min(cursor.value.row, Math.max(0, rows.value.length - 1))
  }
  bar.value = Math.min(bar.value, model.value.bars - 1)
})

/** The row the cursor starts on: the row of the first note, else the root. */
function homeRow() {
  const first = model.value.cells.find((c) => c !== null)
  const at = rowOf(first ?? 0)
  return at >= 0 ? at : Math.max(0, rows.value.findIndex((r) => r.inKey))
}
cursor.value = { step: 0, row: homeRow() }

const gridEl = ref(null)
const cellEl = (step, row) => gridEl.value?.querySelector(`[data-step="${step}"][data-rowix="${row}"]`) ?? null
function focusCursor() {
  nextTick(() => {
    const el = cellEl(cursor.value.step, cursor.value.row)
    el?.focus({ preventScroll: false })
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  })
}
function moveTo(step, row, { focus = true } = {}) {
  cursor.value = { step, row }
  bar.value = Math.floor(step / model.value.perBar)
  if (focus) focusCursor()
}

// ---------------------------------------------------------------- writes

function write(next) {
  const text = printNotes(next)
  if (text === src.value && props.value?.t === 'mini') return true
  const res = props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'mini', src: text } })
  error.value = res?.refused ?? ''
  return !res?.refused
}

const stepWord = (i) => `step ${(i % model.value.perBar) + 1}${model.value.bars > 1 ? ` of bar ${Math.floor(i / model.value.perBar) + 1}` : ''}`

function onCell(row, step) {
  if (!row.inKey) return
  moveTo(step, rows.value.indexOf(row), { focus: false })
  entering.value = true
  const had = model.value.cells[step] === row.degree
  if (!write(toggleCell(model.value, step, row.degree))) return
  status.value = had
    ? `${stepWord(step)} is a rest.`
    : `${stepWord(step)} is ${nameOfDegree(row.degree, key.value)}.`
  if (!had) audition(row.degree)
}

function clearStep() {
  const step = cursor.value.step
  if (model.value.cells[step] === null) return
  if (write(setCell(model.value, step, null))) status.value = `${stepWord(step)} is a rest.`
}

// ---------------------------------------------------------------- audition

async function audition(degree) {
  const engine = props.store.engine
  const program = programNow()
  if (!engine?.audition || !program) return
  try {
    const set = setProp(program, mf.value, { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'mini', src: String(degree) } })
    if (set.refused) return
    const track = findNode(set.program, props.nodeId, mf.value)?.track
    if (!track) return
    // Only this track is heard: the other tracks and statements stay out of the one-note snippet.
    const solo = { ...set.program, children: set.program.children.filter((c) => c.type !== 'track' || c.id === track.id) }
    await engine.audition(print(solo, mf.value, 'display'), 1)
  } catch (err) {
    status.value = `Could not play that note: ${err?.message ?? err}`
  }
}

// ---------------------------------------------------------------- the piano

const root = ref(null)
const OFF = `ns-notes-${uid}-off`

/** The note a piano key or a computer key plays: heard, and written to the selected step, which then moves on. */
function enterNote(midi, name) {
  const k = key.value
  if (!k) {
    status.value = `Narsil does not know the key ${keyText.value} yet, so the piano cannot give a note.`
    return
  }
  const degree = noteToDegree(midi, k)
  if (degree === null) {
    status.value = `${name} is not in ${k.label}, so it is not added.`
    return
  }
  audition(degree)
  if (!entering.value) {
    status.value = `${name} played. Select a step in the grid to write notes there.`
    return
  }
  const step = cursor.value.step
  if (!write(setCell(model.value, step, degree))) return
  const next = (step + 1) % total.value
  const at = rowOf(degree)
  moveTo(next, at >= 0 ? at : cursor.value.row, { focus: false })
  status.value = `${name} on ${stepWord(step)}. Next is ${stepWord(next)}.`
}

function onNoteOn(e) {
  enterNote(e.midi, String(e.note ?? '').replace('♯', '#'))
}

/** The piano has no per-key slot: mark its buttons from outside, by the note each one stands for. */
function markKeys() {
  const buttons = root.value?.querySelectorAll('.cp-piano__keys button[data-index]') ?? []
  for (const el of buttons) {
    const midi = LOW_MIDI + Number(el.dataset.index)
    const off = !!key.value && !inScale(midi, key.value)
    el.toggleAttribute('data-off-scale', off)
    if (off) el.setAttribute('aria-describedby', OFF)
    else el.removeAttribute('aria-describedby')
  }
}
onMounted(markKeys)
onUpdated(markKeys)
watch(key, () => nextTick(markKeys))

// ---------------------------------------------------------------- the grid keyboard

function onKeydown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const { step, row } = cursor.value
  const per = model.value.perBar
  const rowStep = (dir) => {
    for (let r = row + dir; r >= 0 && r < rows.value.length; r += dir) if (rows.value[r].inKey) return r
    return row
  }
  switch (e.key) {
    case 'ArrowLeft': moveTo(Math.max(0, step - 1), row); break
    case 'ArrowRight': moveTo(Math.min(total.value - 1, step + 1), row); break
    case 'ArrowUp': moveTo(step, rowStep(-1)); break
    case 'ArrowDown': moveTo(step, rowStep(1)); break
    case 'Home': moveTo(Math.floor(step / per) * per, row); break
    case 'End': moveTo(Math.floor(step / per) * per + per - 1, row); break
    case 'PageUp': if (model.value.bars > 1) moveTo(Math.max(0, step - per), row); break
    case 'PageDown': if (model.value.bars > 1) moveTo(Math.min(total.value - 1, step + per), row); break
    case 'Delete':
    case 'Backspace': clearStep(); break
    case 'Escape':
      if (!entering.value) return
      entering.value = false
      status.value = 'Step entry is off. The piano only plays.'
      break
    default: {
      const at = KEYMAP.indexOf(e.key.toLowerCase())
      if (e.key.length !== 1 || at < 0) return
      const midi = LOW_MIDI + at
      enterNote(midi, nameFor(midi))
      focusCursor()
      break
    }
  }
  e.preventDefault()
}

function nameFor(midi) {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  return NAMES[midi % 12] + (Math.floor(midi / 12) - 1)
}

// ---------------------------------------------------------------- the pickers

const stepOptions = computed(() => {
  const all = STEP_CHOICES.includes(model.value.perBar) ? STEP_CHOICES : [...STEP_CHOICES, model.value.perBar].sort((a, b) => a - b)
  return all.map((n) => ({ value: n, label: String(n) }))
})
const barsOptions = computed(() => {
  const all = BAR_CHOICES.includes(model.value.bars) ? BAR_CHOICES : [...BAR_CHOICES, model.value.bars].sort((a, b) => a - b)
  return all.map((n) => ({ value: n, label: String(n) }))
})
const barOptions = computed(() => Array.from({ length: model.value.bars }, (_, i) => ({ value: i, label: String(i + 1) })))

function setSteps(n) {
  n = Number(n)
  if (!n || n === model.value.perBar) return
  const res = resizeSteps(model.value, n)
  if (!res.ok) {
    status.value = res.reason
    return
  }
  if (write(res.model)) {
    cursor.value = { step: Math.min(res.model.cells.length - 1, Math.round((cursor.value.step * n) / model.value.perBar)), row: cursor.value.row }
    status.value = `${n} steps a bar.`
  }
}
function setBars(n) {
  n = Number(n)
  if (!n || n === model.value.bars) return
  if (write(resizeBars(model.value, n))) {
    bar.value = Math.min(bar.value, n - 1)
    status.value = `${n} bar${n === 1 ? '' : 's'}.`
  }
}

// ---------------------------------------------------------------- the playhead: one frame loop, stopped on unmount

const head = ref(-1)
let raf = 0
let alive = false
function tick() {
  if (!alive) return
  const eng = props.engine ?? props.store.engine
  const heads = eng?.playheads?.() ?? {}
  const trackId = findNode(programNow() ?? { children: [] }, props.nodeId, mf.value)?.track?.id
  const p = trackId !== undefined && Number.isInteger(heads[trackId]) ? heads[trackId] : -1
  if (p !== head.value) head.value = p
  raf = requestAnimationFrame(tick)
}
onMounted(() => {
  alive = true
  raf = requestAnimationFrame(tick)
})
onBeforeUnmount(() => {
  alive = false
  cancelAnimationFrame(raf)
})
/** The step, inside the shown bar, that the playhead is on. */
const playing = computed(() => playheadStep(head.value, model.value.perBar))

const gridStyle = computed(() => ({ '--ns-steps': model.value.perBar }))
const countText = computed(() => {
  const n = model.value.cells.filter((c) => c !== null).length
  return `${n} of ${total.value} steps have a note`
})
</script>

<template>
  <div ref="root" class="ns-notes" data-testid="step-notes" :data-prop="prop.name">
    <div class="ns-notes__pickers">
      <CpSelect :model-value="model.perBar" :options="stepOptions" :label="`${label} steps a bar`" size="sm" @update:model-value="setSteps" />
      <CpSegmentedControl :model-value="model.bars" :options="barsOptions" legend="Bars" size="sm" @update:model-value="setBars" />
      <CpSegmentedControl
        v-if="model.bars > 1"
        :model-value="barShown"
        :options="barOptions"
        legend="Bar shown"
        size="sm"
        @update:model-value="(n) => (bar = Number(n))"
      />
      <CpSwitch v-model="showAll" label="Show all notes" />
    </div>

    <p v-if="!parsed.ok" class="ns-notes__hint" data-testid="refused">{{ parsed.reason }}</p>

    <div
      ref="gridEl"
      class="ns-notes__grid"
      role="grid"
      :aria-label="`${label}, key ${keyLabel}${model.bars > 1 ? `, bar ${barShown + 1} of ${model.bars}` : ''}`"
      :style="gridStyle"
      data-testid="grid"
      @keydown="onKeydown"
    >
      <div class="ns-notes__row ns-notes__row--head" role="row">
        <span class="ns-notes__corner" role="columnheader"><span class="ns-sr-only">Note</span></span>
        <span
          v-for="(i, k) in stepIds"
          :key="i"
          role="columnheader"
          class="ns-notes__colhead"
          :data-playing="playing === k || undefined"
          :data-selected="entering && cursor.step === i || undefined"
          :data-beat="k % 4 === 0 || undefined"
        >{{ k + 1 }}<span v-if="playing === k" class="ns-sr-only">, playing</span></span>
      </div>
      <div
        v-for="(r, ri) in rows"
        :key="r.id"
        class="ns-notes__row"
        role="row"
        :data-root="r.root || undefined"
        :data-off-key="!r.inKey || undefined"
      >
        <span class="ns-notes__rowhead" role="rowheader">{{ r.label }}<span v-if="!r.inKey" class="ns-sr-only">, not in the key</span></span>
        <span v-for="(i, k) in stepIds" :key="i" role="gridcell" class="ns-notes__cellbox">
          <button
            type="button"
            class="ns-notes__cell"
            :class="{ 'ns-notes__cell--on': model.cells[i] === r.degree && r.degree !== null }"
            :aria-label="`${r.label}, ${stepWord(i)}`"
            :aria-pressed="model.cells[i] === r.degree && r.degree !== null"
            :aria-disabled="!r.inKey || undefined"
            :tabindex="cursor.step === i && cursor.row === ri ? 0 : -1"
            :data-step="i"
            :data-rowix="ri"
            :data-degree="r.degree ?? undefined"
            :data-playing="playing === k || undefined"
            :data-selected="entering && cursor.step === i || undefined"
            :data-beat="k % 4 === 0 || undefined"
            @click="onCell(r, i)"
            @focus="cursor = { step: i, row: ri }"
          ></button>
        </span>
      </div>
    </div>

    <p v-if="error" class="ns-notes__error" role="alert" data-testid="error">{{ error }}</p>
    <p class="ns-notes__hint" data-testid="entry">
      <span data-testid="count">{{ countText }}. Key: {{ keyLabel }}.</span>{{ " " }}
      <template v-if="entering">Step {{ (cursor.step % model.perBar) + 1 }}<template v-if="model.bars > 1"> of bar {{ Math.floor(cursor.step / model.perBar) + 1 }}</template> is selected: press a piano key to write a note there and move on. Escape stops step entry.</template>
      <template v-else>Click a cell to put a note on a step, and again to make it a rest. Then the piano writes notes step by step.</template>
    </p>
    <span :id="OFF" class="ns-sr-only">Not in the key {{ keyLabel }}.</span>
    <CpPiano
      class="ns-notes__piano"
      :start-octave="BASE_OCTAVE"
      :octaves="2"
      :label="`${label} piano, key ${keyLabel}`"
      @note-on="onNoteOn"
    />
    <p class="ns-sr-only" role="status" data-testid="status">{{ status }}</p>
  </div>
</template>

<style scoped>
.ns-notes { display: grid; gap: var(--cp-space-2, 8px); align-content: start; min-width: 0; }
.ns-notes__pickers { display: flex; flex-wrap: wrap; align-items: end; gap: var(--cp-space-3, 12px); }
.ns-notes__hint { margin: 0; color: var(--cp-ink-muted, inherit); font-size: 0.875em; }
.ns-notes__error { margin: 0; color: var(--cp-ink); font-weight: 600; }

/* The grid scrolls inside its own box; the note names stay at the left and the step numbers at the top. */
.ns-notes__grid {
  --ns-cell: 1.5rem;
  display: grid;
  max-height: min(14rem, 32vh);
  overflow: auto;
  border: 1px solid var(--cp-border, currentColor);
  border-radius: var(--cp-radius-sm, 4px);
  background: var(--cp-well, transparent);
  color: var(--cp-ink);
}
.ns-notes__row { display: grid; grid-template-columns: 3.5rem repeat(var(--ns-steps), minmax(1.5rem, 1fr)); }
.ns-notes__row--head { position: sticky; top: 0; z-index: 2; background: var(--cp-page, Canvas); }
.ns-notes__corner, .ns-notes__rowhead {
  position: sticky; left: 0; z-index: 1; background: var(--cp-page, Canvas);
  font-family: var(--cp-font-mono, monospace); font-size: 0.8125rem;
  display: flex; align-items: center; padding-inline: var(--cp-space-2, 8px);
  min-height: var(--ns-cell);
}
.ns-notes__row--head .ns-notes__corner { z-index: 3; }
.ns-notes__row[data-root] .ns-notes__rowhead { font-weight: 700; }
.ns-notes__row[data-off-key] .ns-notes__rowhead { font-style: italic; opacity: 0.85; text-decoration: line-through; }
.ns-notes__colhead {
  display: flex; align-items: center; justify-content: center; min-height: var(--ns-cell);
  font-size: 0.75rem; font-variant-numeric: tabular-nums; border-inline-start: 1px solid transparent;
}
.ns-notes__colhead[data-beat] { border-inline-start-color: var(--cp-border, currentColor); }
/* Playing and selected are shapes, never colour alone: an ink bar under the playing step, a frame round the selected one. */
.ns-notes__colhead[data-playing] { border-block-end: 3px solid var(--cp-ink); font-weight: 700; }
.ns-notes__colhead[data-selected] { outline: 2px solid var(--cp-ink); outline-offset: -2px; }
.ns-notes__cellbox { display: flex; min-width: 0; }
.ns-notes__cell {
  flex: 1; min-width: 0; min-height: var(--ns-cell); margin: 0; padding: 0; cursor: pointer;
  border: 1px solid var(--cp-border, currentColor); border-width: 0 0 1px 1px; border-radius: 0;
  background: transparent; color: inherit;
}
.ns-notes__cell[data-beat] { border-inline-start-width: 2px; }
.ns-notes__cell[data-playing] { background: color-mix(in srgb, var(--cp-ink) 10%, transparent); }
.ns-notes__cell[data-selected] { background: color-mix(in srgb, var(--cp-ink) 12%, transparent); }
.ns-notes__cell--on {
  background: var(--cp-blue-graphic); box-shadow: inset 0 0 0 2px var(--cp-ink); border-radius: 3px;
}
.ns-notes__cell--on[data-selected] { background: var(--cp-blue-graphic); box-shadow: inset 0 0 0 3px var(--cp-ink); }
.ns-notes__cell:focus-visible { outline: var(--cp-focus-width, 2px) solid var(--cp-focus, currentColor); outline-offset: -2px; position: relative; z-index: 1; }
.ns-notes__cell[aria-disabled='true'] { cursor: not-allowed; background-image: repeating-linear-gradient(135deg, transparent 0 4px, color-mix(in srgb, var(--cp-ink) 18%, transparent) 4px 5px); }

/* A piano key that is not in the key: a dashed outline and a strike through its label, never colour alone. */
.ns-notes__piano :deep(button[data-off-scale]) {
  outline: 2px dashed var(--cp-ink, currentColor);
  outline-offset: -4px;
  text-decoration: line-through;
}
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
