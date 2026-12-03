<script setup>
// The piano roll (docs/NOTES-UX.md): a vertical keyboard, a grid of 16 steps a bar by chromatic pitch rows, a step
// cursor, the playhead, and a text line with the notes as names. Keyboard first: with the roll focused, the computer
// keys A W S E D F T G Y H U J K O L P ; ' play AND write the note at the cursor and move on; Z and X shift the
// octave; arrows move the cursor (Up and Down the pitch, Left and Right the step); Backspace clears the step before
// the cursor, Delete the one under it; Enter puts or clears the cursor's note on its step.
//
// Any pattern shows: a plain one is read directly; anything else (repeats, Add and Subtract pieces) is read through
// engine.queryNotes, and the FIRST edit flattens it into explicit steps, in the same undo step as the edit.
// A run of typed notes is one undo step (the store's coalescing on the Notes property); a click, a text-line
// commit, or moving the cursor closes the run.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, unref, watch } from 'vue'
import { CpSegmentedControl, CpSelect } from '@coviyarce/covi-pi-1-design'
import manifestDefault from '../../core/manifest/index.js'
import { print } from '../../core/print/index.js'
import { findNode, setProp } from '../../core/tree/index.js'
import {
  BAR_CHOICES, KEYMAP, STEPS, exprOf, lineText, nameOf, parseKey, parseLine, readDirect, rollFromQuery, rowsFor,
  setBars, setStep, toValue, toggleStep, emptyRoll, inKey
} from './rollModel.js'

const props = defineProps({
  /** The Notes PieceNode ({ id, piece: 'notes', props }). */
  node: { type: Object, required: true },
  /** The store: program, dispatch, commit, engine, manifest. */
  store: { type: Object, required: true },
  engine: { type: Object, default: undefined },
  /** The track's display name, for labels. */
  trackName: { type: String, default: '' },
  /** A selector the key and bar controls are moved to (the shell's detail header), so they share its row. */
  toolsTo: { type: String, default: '' }
})
const emit = defineEmits(['status'])

const uid = `ns-roll-${Math.random().toString(36).slice(2, 8)}`
const mf = computed(() => props.store.manifest ?? manifestDefault)
const eng = () => props.engine ?? props.store.engine
const programNow = () => unref(props.store.program)
const notesProp = computed(() => mf.value.byId(props.node.piece)?.props.find((p) => p.type === 'notes'))
const keyProp = computed(() => mf.value.byId(props.node.piece)?.props.find((p) => p.type === 'scale'))
const propName = computed(() => notesProp.value?.name ?? 'notes')

// ---------------------------------------------------------------- the key

const keyText = computed(() => {
  const v = props.node.props?.[keyProp.value?.name ?? 'key']
  if (v && v.t === 'name' && typeof v.v === 'string') return v.v
  return typeof keyProp.value?.default === 'string' ? keyProp.value.default : 'g:minor'
})
const key = computed(() => parseKey(keyText.value))
const keyLabel = computed(() => key.value?.label ?? keyText.value)

// The key's root and mode, stored Strudel style ('g:minor', 'd#:harmonic:minor'), as the Inspector's scale editor does.
const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const MODES = ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian', 'harmonic minor', 'melodic minor', 'minor pentatonic', 'major pentatonic']
const keyParts = computed(() => {
  const at = keyText.value.indexOf(':')
  return at < 0 ? { root: keyText.value, mode: 'major' } : { root: keyText.value.slice(0, at), mode: keyText.value.slice(at + 1).replace(/:/g, ' ') }
})
const rootOptions = computed(() => {
  const r = keyParts.value.root
  return (ROOTS.some((x) => x.toLowerCase() === r.toLowerCase()) ? ROOTS : [...ROOTS, r]).map((x) => ({ value: x, label: x }))
})
const rootValue = computed(() => rootOptions.value.find((o) => o.value.toLowerCase() === keyParts.value.root.toLowerCase())?.value ?? 'C')
const modeOptions = computed(() => (MODES.includes(keyParts.value.mode) ? MODES : [...MODES, keyParts.value.mode]).map((x) => ({ value: x, label: x })))
function setKey(root, mode) {
  const v = `${String(root).toLowerCase()}:${String(mode).replace(/ /g, ':')}`
  if (v === keyText.value || !keyProp.value) return
  closeRun()
  const res = props.store.dispatch('setProp', { nodeId: props.node.id, prop: keyProp.value.name, value: { t: 'name', v } })
  props.store.commit?.()
  say(res?.refused ?? `Key: ${parseKey(v)?.label ?? v}. The notes keep their numbers of the key.`)
}

// ---------------------------------------------------------------- reading the pattern

const value = computed(() => props.node.props?.[propName.value])
const fallback = computed(() => String(notesProp.value?.default ?? ''))

/** What the roll shows: { roll, direct, reason?, truncated? }. */
const reading = computed(() => {
  const v = value.value
  if (!v || v.t === 'mini') {
    const r = readDirect(v ? v.src : fallback.value, key.value)
    if (r.ok) return { roll: r.roll, direct: true }
  }
  const expr = exprOf(v, mf.value, fallback.value)
  const engine = eng()
  if (expr === null || !engine?.queryNotes) return { roll: emptyRoll(), direct: false, reason: 'Narsil cannot read the notes of this pattern.' }
  const q = engine.queryNotes(expr, { cycles: 16, stepsPerBar: STEPS, key: keyText.value })
  if (!q.ok) return { roll: emptyRoll(), direct: false, reason: q.reason ?? 'Narsil cannot read the notes of this pattern.' }
  const { roll, truncated } = rollFromQuery(q.midi)
  return { roll, direct: false, truncated }
})
const roll = computed(() => reading.value.roll)
const total = computed(() => roll.value.cells.length)
const rows = computed(() => rowsFor(roll.value, key.value))

// ---------------------------------------------------------------- status (visible and announced)

const status = ref('')
function say(text) {
  status.value = text
  emit('status', text)
}

// ---------------------------------------------------------------- writes

let typingRun = false
/** The conversion message of the current run of typing: it stays on screen while the run goes on. */
let runNotice = ''
function closeRun() {
  if (typingRun) props.store.commit?.()
  typingRun = false
  runNotice = ''
}

/**
 * Store a new roll. `typing` keeps the step open, so a run of typed notes is one undo step. The first edit of a
 * pattern that was not plain flattens it (the Add and Subtract pieces inside it go with it), in the same step.
 */
function write(next, { typing = false } = {}) {
  const was = reading.value
  if (!typing) closeRun()
  const res = props.store.dispatch('setProp', { nodeId: props.node.id, prop: propName.value, value: toValue(next, key.value) }, typing ? { coalesce: true } : {})
  if (res?.refused) {
    if (res.refused !== 'Nothing changed.') say(res.refused)
    return false
  }
  if (typing) typingRun = true
  else props.store.commit?.()
  if (!was.direct) {
    const notice = was.reason
      ? `Started new steps: ${was.reason} Undo to restore the original pattern.`
      : `Converted to steps — Undo to restore the original pattern.${was.truncated ? ' The original repeated over more than 8 bars; the first 8 are kept.' : ''}`
    if (typing) runNotice = notice
    say(notice)
    return 'converted'
  }
  return true
}

// ---------------------------------------------------------------- the cursor and the octave

const cursor = ref({ step: 0, midi: 55 })
const octave = ref(3)
function homeCursor() {
  const first = roll.value.cells.find((c) => c !== null)
  cursor.value = { step: 0, midi: first ?? (key.value ? 48 + key.value.root : 60) }
}
homeCursor()
watch(() => props.node.id, () => { homeCursor(); nextTick(() => scrollToCursor('center')) })
watch(total, (n) => { if (cursor.value.step >= n) cursor.value = { ...cursor.value, step: n - 1 } })

const kbLow = computed(() => 12 * (octave.value + 1))
const kbRange = computed(() => `${nameOf(kbLow.value, key.value)} to ${nameOf(kbLow.value + KEYMAP.length - 1, key.value)}`)

const stepWord = (i) => `bar ${Math.floor(i / STEPS) + 1} step ${(i % STEPS) + 1}`
const cellId = (midi, step) => `${uid}-c${midi}-${step}`
const activeId = computed(() => cellId(cursor.value.midi, cursor.value.step))
const cursorLabel = computed(() => {
  const { midi, step } = cursor.value
  const here = roll.value.cells[step]
  const on = here === midi ? 'note' : here === null ? 'rest' : `${nameOf(here, key.value)} on this step`
  return `${nameOf(midi, key.value)}${inKey(midi, key.value) ? '' : ', not in the key'}, ${stepWord(step)}, ${on}`
})

// ---------------------------------------------------------------- audition

async function audition(midi) {
  const engine = props.store.engine ?? eng()
  const program = programNow()
  if (!engine?.audition || !program) return
  try {
    const one = toValue({ bars: 1, cells: [midi] }, key.value)
    const set = setProp(program, mf.value, { nodeId: props.node.id, prop: propName.value, value: one })
    if (set.refused) return
    const track = findNode(set.program, props.node.id, mf.value)?.track
    if (!track) return
    const solo = { ...set.program, children: set.program.children.filter((c) => c.type !== 'track' || c.id === track.id) }
    await engine.audition(print(solo, mf.value, 'display'), 1)
  } catch (err) {
    say(`Could not play that note: ${err?.message ?? err}`)
  }
}

// ---------------------------------------------------------------- actions

/** A computer key (or a call from the shell): play the note, write it at the cursor, move on. */
function typeNote(midi) {
  const step = cursor.value.step
  audition(midi)
  const r = write(setStep(roll.value, step, midi), { typing: true })
  if (!r) return
  const next = (step + 1) % total.value
  cursor.value = { step: next, midi }
  if (r !== 'converted') say(`${nameOf(midi, key.value)} on ${stepWord(step)}.${runNotice ? ` ${runNotice}` : ''}`)
  scrollToCursor()
}

function clearAt(step) {
  if (roll.value.cells[step] !== null) write(setStep(roll.value, step, null), { typing: true })
  say(`${stepWord(step)} is a rest.`)
}

function toggleAtCursor() {
  const { step, midi } = cursor.value
  const had = roll.value.cells[step] === midi
  if (write(toggleStep(roll.value, step, midi)) && !had) audition(midi)
  say(had ? `${stepWord(step)} is a rest.` : `${nameOf(midi, key.value)} on ${stepWord(step)}.`)
}

function onCellDown(midi, step, e) {
  if (e.button !== 0) return
  e.preventDefault()
  cursor.value = { step, midi }
  focusGrid()
  toggleAtCursor()
}

function onKeyPress(midi) {
  cursor.value = { ...cursor.value, midi }
  audition(midi)
  say(`${nameOf(midi, key.value)}. Press a cell or a computer key to write it.`)
}

function move(step, midi) {
  closeRun()
  cursor.value = { step: Math.max(0, Math.min(total.value - 1, step)), midi: Math.max(0, Math.min(127, midi)) }
  scrollToCursor()
}

/**
 * Handle a key. Returns true when the roll used it. Exposed, so the shell can pass on a note key pressed while the
 * focus is elsewhere (on the track's tile, say): one click on the track, then typing writes notes.
 */
function handleKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return false
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
  const { step, midi } = cursor.value
  const at = KEYMAP.indexOf(k)
  if (at >= 0) {
    if (e.repeat) return true
    typeNote(kbLow.value + at)
    return true
  }
  switch (k) {
    case 'z': if (octave.value > 0) octave.value--; say(`Computer keys play ${kbRange.value}.`); return true
    case 'x': if (octave.value < 7) octave.value++; say(`Computer keys play ${kbRange.value}.`); return true
    case 'ArrowLeft': move(step - 1, midi); return true
    case 'ArrowRight': move(step + 1, midi); return true
    case 'ArrowUp': move(step, midi + (e.shiftKey ? 12 : 1)); return true
    case 'ArrowDown': move(step, midi - (e.shiftKey ? 12 : 1)); return true
    case 'Home': move(Math.floor(step / STEPS) * STEPS, midi); return true
    case 'End': move(Math.floor(step / STEPS) * STEPS + STEPS - 1, midi); return true
    case 'PageUp': move(step - STEPS, midi); return true
    case 'PageDown': move(step + STEPS, midi); return true
    case 'Enter': toggleAtCursor(); return true
    case 'Delete': clearAt(step); return true
    case 'Backspace': {
      const prev = (step - 1 + total.value) % total.value
      cursor.value = { ...cursor.value, step: prev }
      clearAt(prev)
      scrollToCursor()
      return true
    }
  }
  return false
}

function onGridKeydown(e) {
  if (handleKey(e)) e.preventDefault()
}

function setBarCount(n) {
  n = Number(n)
  if (!n || n === roll.value.bars) return
  if (write(setBars(roll.value, n))) say(`${n} bar${n === 1 ? '' : 's'}.`)
}

// ---------------------------------------------------------------- the text line

const draft = ref('')
const editingLine = ref(false)
const problems = ref([])
const shown = computed(() => lineText(roll.value, key.value))
watch(shown, (t) => { if (!editingLine.value) draft.value = t }, { immediate: true })

function commitLine() {
  const r = parseLine(draft.value, key.value)
  if (!r.ok) {
    problems.value = r.problems
    say(`Not saved: ${r.problems.map((p) => p.reason).join(' ')}`)
    return
  }
  problems.value = []
  editingLine.value = false
  const res = write(r.roll)
  if (res === true) say('Notes saved.')
  draft.value = lineText(r.roll, key.value)
}
function onLineKeydown(e) {
  if (e.key === 'Enter') {
    e.preventDefault()
    commitLine()
  } else if (e.key === 'Escape') {
    editingLine.value = false
    problems.value = []
    draft.value = shown.value
  }
}
function onLineInput(e) {
  editingLine.value = true
  draft.value = e.target.value
  problems.value = []
}
const lineError = computed(() => problems.value.map((p) => p.reason).join(' '))

// ---------------------------------------------------------------- layout: sizes and scrolling

const rootEl = ref(null)
/** Leaving the roll closes a run of typed notes: the next note starts a new undo step. */
function onFocusOut(e) {
  if (!rootEl.value?.contains(e.relatedTarget)) closeRun()
}

const scroller = ref(null)
const gridEl = ref(null)
const width = ref(800)
const KEYS_W = 64
let ro = null
onMounted(() => {
  ro = typeof ResizeObserver === 'function' ? new ResizeObserver(([e]) => { width.value = e.contentRect.width }) : null
  if (ro && scroller.value) ro.observe(scroller.value)
  nextTick(() => scrollToCursor('center'))
})
onBeforeUnmount(() => ro?.disconnect())
/** Step width: a whole bar fits; up to two bars fit; beyond that it scrolls sideways. */
const stepW = computed(() => Math.max(22, Math.floor((width.value - KEYS_W - 2) / Math.min(total.value, 32))))
const canvasStyle = computed(() => ({ '--ns-step-w': `${stepW.value}px`, '--ns-steps': total.value, '--ns-keys-w': `${KEYS_W}px` }))

function scrollToCursor(how = 'nearest') {
  nextTick(() => {
    const el = scroller.value
    const cell = el?.querySelector(`#${CSS.escape(activeId.value)}`)
    if (!el || !cell) return
    const er = el.getBoundingClientRect()
    const cr = cell.getBoundingClientRect()
    const top = cr.top - er.top + el.scrollTop
    const left = cr.left - er.left + el.scrollLeft
    if (how === 'center') el.scrollTop = Math.max(0, top - el.clientHeight / 2)
    else if (cr.top < er.top + 24) el.scrollTop = top - 24
    else if (cr.bottom > er.bottom) el.scrollTop = top - el.clientHeight + cr.height + 4
    if (cr.left < er.left + KEYS_W) el.scrollLeft = Math.max(0, left - KEYS_W - 8)
    else if (cr.right > er.right) el.scrollLeft = left - el.clientWidth + cr.width + 8
  })
}

function focusGrid() {
  gridEl.value?.focus({ preventScroll: true })
}

// ---------------------------------------------------------------- the playhead

const head = ref(-1)
let raf = 0
let alive = false
let lastStep = -1
let barCount = 0
function tick() {
  if (!alive) return
  const heads = eng()?.playheads?.() ?? {}
  const trackId = findNode(programNow() ?? { children: [] }, props.node.id, mf.value)?.track?.id
  const p = trackId !== undefined && Number.isInteger(heads[trackId]) ? heads[trackId] : -1
  if (p < 0) {
    barCount = 0
    lastStep = -1
    if (head.value !== -1) head.value = -1
  } else {
    // The engine gives the step inside the bar; count the bars by the wraps (approximate when opened mid-play).
    if (lastStep >= 0 && p < lastStep) barCount++
    lastStep = p
    const at = (barCount % roll.value.bars) * STEPS + p
    if (at !== head.value) head.value = at
  }
  raf = requestAnimationFrame(tick)
}
onMounted(() => { alive = true; raf = requestAnimationFrame(tick) })
onBeforeUnmount(() => { alive = false; cancelAnimationFrame(raf); closeRun() })

const noteCount = computed(() => roll.value.cells.filter((c) => c !== null).length)
const facts = computed(() =>
  [
    `${noteCount.value} notes in ${roll.value.bars} bar${roll.value.bars === 1 ? '' : 's'}`,
    outOfKey.value ? `${outOfKey.value} outside ${keyLabel.value}, so the code uses note names` : '',
    reading.value.direct ? '' : 'read from the pattern; your first edit turns it into steps'
  ].filter(Boolean).join(' · ')
)
const outOfKey = computed(() => roll.value.cells.filter((c) => c !== null && !inKey(c, key.value)).length)
const barOptions = BAR_CHOICES.map((n) => ({ value: n, label: String(n) }))
const steps = computed(() => Array.from({ length: total.value }, (_, i) => i))

defineExpose({ handleKey, focus: focusGrid })
</script>

<template>
  <div ref="rootEl" class="ns-roll" data-testid="piano-roll" :data-node="node.id" @focusout="onFocusOut">
    <Teleport :to="toolsTo || undefined" :disabled="!toolsTo" defer>
      <div class="ns-roll__bar">
        <div class="ns-roll__keysel">
          <span class="ns-roll__caption" aria-hidden="true">Key</span>
          <CpSelect size="sm" :model-value="rootValue" :options="rootOptions" label="Key root" @update:model-value="(r) => setKey(r, keyParts.mode)" />
          <CpSelect size="sm" :model-value="keyParts.mode" :options="modeOptions" label="Key mode" @update:model-value="(m) => setKey(rootValue, m)" />
        </div>
        <div class="ns-roll__bars">
          <span class="ns-roll__caption" aria-hidden="true">Bars</span>
          <CpSegmentedControl :model-value="roll.bars" :options="barOptions" legend="Bars" hide-legend size="sm" @update:model-value="setBarCount" />
        </div>
      </div>
    </Teleport>

    <div ref="scroller" class="ns-roll__scroll" data-testid="roll-scroll">
      <div class="ns-roll__canvas" :style="canvasStyle">
        <div class="ns-roll__corner" aria-hidden="true">{{ keyLabel }}</div>
        <div class="ns-roll__ruler" aria-hidden="true">
          <span
            v-for="i in steps"
            :key="i"
            class="ns-roll__tick"
            :data-bar="i % STEPS === 0 || undefined"
            :data-beat="i % 4 === 0 || undefined"
            :data-playing="head === i || undefined"
            :data-cursor="cursor.step === i || undefined"
          >{{ i % STEPS === 0 ? Math.floor(i / STEPS) + 1 : i % 4 === 0 ? `.${(i % STEPS) / 4 + 1}` : '' }}</span>
        </div>

        <div class="ns-roll__keys" role="group" :aria-label="`Piano, ${keyLabel}. Click a key to hear it.`">
          <button
            v-for="r in rows"
            :key="r.midi"
            type="button"
            class="ns-roll__key"
            :class="{ 'is-black': r.black, 'is-root': r.root, 'is-off': !r.inKey, 'is-cursor': cursor.midi === r.midi }"
            :aria-label="`${r.label}${r.inKey ? '' : ', not in the key'}`"
            tabindex="-1"
            @click="onKeyPress(r.midi)"
          >{{ r.label }}</button>
        </div>

        <div
          ref="gridEl"
          class="ns-roll__grid"
          role="grid"
          tabindex="0"
          :aria-label="`${trackName || 'Track'} notes: rows are notes, columns are steps. Computer keys write notes, arrows move.`"
          :aria-activedescendant="activeId"
          data-testid="roll-grid"
          @keydown="onGridKeydown"
        >
          <div v-for="r in rows" :key="r.midi" class="ns-roll__row" role="row" :data-midi="r.midi" :data-in-key="r.inKey || undefined" :data-root="r.root || undefined">
            <div
              v-for="i in steps"
              :id="cellId(r.midi, i)"
              :key="i"
              role="gridcell"
              class="ns-roll__cell"
              :data-step="i"
              :data-on="roll.cells[i] === r.midi || undefined"
              :data-beat="i % 4 === 0 || undefined"
              :data-bar="i % STEPS === 0 || undefined"
              :data-playing="head === i || undefined"
              :data-cursor="cursor.step === i && cursor.midi === r.midi || undefined"
              :data-col="cursor.step === i || undefined"
              :aria-label="cursor.step === i && cursor.midi === r.midi ? cursorLabel : undefined"
              :aria-selected="roll.cells[i] === r.midi ? 'true' : undefined"
              @mousedown="onCellDown(r.midi, i, $event)"
            ></div>
          </div>
        </div>
      </div>
    </div>

    <div class="ns-roll__line">
      <label class="ns-roll__line-label" :for="`${uid}-line`">Notes as text</label>
      <input
        :id="`${uid}-line`"
        class="ns-roll__line-input"
        :class="{ 'is-invalid': problems.length }"
        type="text"
        :value="draft"
        autocomplete="off"
        spellcheck="false"
        :aria-invalid="problems.length ? 'true' : undefined"
        :aria-describedby="`${uid}-line-help ${uid}-line-err`"
        data-testid="roll-line"
        @input="onLineInput"
        @keydown="onLineKeydown"
        @blur="editingLine && !problems.length && draft !== shown ? commitLine() : null"
      />
      <p :id="`${uid}-line-help`" class="ns-sr-only">Note names (G3, bb, C#4), numbers of the key (0 is {{ key ? nameOf(48 + key.root, key) : 'the root' }}) and ~ for a rest, one per step; | ends a bar. Enter saves.</p>
      <ul v-if="problems.length" :id="`${uid}-line-err`" class="ns-roll__problems" data-testid="roll-problems">
        <li v-for="p in problems" :key="`${p.index}-${p.word}`"><mark v-if="p.word" class="ns-roll__bad">{{ p.word }}</mark> {{ p.reason }}</li>
      </ul>
      <span v-else :id="`${uid}-line-err`" hidden></span>
    </div>

    <p class="ns-roll__hints" data-testid="roll-hints">
      <span><kbd>A</kbd>–<kbd>'</kbd> write {{ kbRange }}</span>
      <span><kbd>Z</kbd><kbd>X</kbd> octave</span>
      <span><kbd>←</kbd><kbd>→</kbd> step</span>
      <span><kbd>↑</kbd><kbd>↓</kbd> note</span>
      <span><kbd>Enter</kbd> on/off</span>
      <span><kbd>⌫</kbd> rest</span>
      <span>click toggles</span>
      <span>text: G3 bb 0 ~ |</span>
    </p>
    <p class="ns-roll__status" data-testid="roll-line-status" :title="status || facts">
      <span role="status" data-testid="roll-status">{{ status }}</span><span v-if="!status" data-testid="facts">{{ facts }}</span>
    </p>
  </div>
</template>

<style scoped>
.ns-roll { display: flex; flex-direction: column; gap: 6px; min-height: 0; height: 100%; min-width: 0; }
.ns-roll > * { flex: none; }
.ns-roll > .ns-roll__scroll { flex: 1 1 0; }
.ns-roll__bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cp-space-2, 8px) var(--cp-space-4, 16px); }
.ns-roll__keysel, .ns-roll__bars { display: flex; align-items: center; gap: var(--cp-space-2, 8px); }
/* Labels beside their selects, so the controls fit one row with the pane's title. */
/* One visible caption ("Key") for the two selects; their own labels stay for screen readers. */
.ns-roll__keysel :deep(.cp-select) { min-width: 0; width: 4.5rem; }
.ns-roll__keysel :deep(.cp-select:last-child) { width: 8rem; }
.ns-roll__keysel :deep(.cp-select__label) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.ns-roll__caption { font-size: var(--cp-text-caption, 0.8rem); font-weight: 500; color: var(--cp-ink); }
.ns-roll__facts { margin: 0; color: var(--cp-ink-muted); font-size: 0.8rem; flex: 1 1 12rem; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.ns-roll__scroll {
  --ns-row-h: 16px;
  position: relative; overflow: auto; min-height: 0;
  border-radius: var(--cp-radius-key, 6px);
  background: var(--cp-well, var(--cp-page));
  box-shadow: inset 0 1px 2px color-mix(in srgb, var(--cp-ink) 18%, transparent);
}
@media (max-height: 1000px) { .ns-roll__scroll { --ns-row-h: 13px; } }
@media (max-height: 920px) { .ns-roll__scroll { --ns-row-h: 12px; } }
.ns-roll__canvas {
  display: grid;
  grid-template-columns: var(--ns-keys-w) calc(var(--ns-steps) * var(--ns-step-w));
  grid-template-rows: 20px auto;
  width: max-content;
}
.ns-roll__corner, .ns-roll__ruler { position: sticky; top: 0; z-index: 3; background: var(--cp-body, var(--cp-page)); }
.ns-roll__corner { left: 0; z-index: 4; font-family: var(--cp-font-mono); font-size: 11px; display: flex; align-items: center; padding-inline: 6px; color: var(--cp-ink-muted); white-space: nowrap; overflow: hidden; }
.ns-roll__ruler { display: grid; grid-template-columns: repeat(var(--ns-steps), var(--ns-step-w)); border-block-end: 1px solid color-mix(in srgb, var(--cp-ink) 30%, transparent); }
.ns-roll__tick { font-family: var(--cp-font-mono); font-size: 11px; line-height: 20px; padding-inline-start: 3px; color: var(--cp-ink-muted); border-inline-start: 1px solid transparent; overflow: hidden; }
.ns-roll__tick[data-beat] { border-inline-start-color: color-mix(in srgb, var(--cp-ink) 25%, transparent); }
.ns-roll__tick[data-bar] { border-inline-start: 2px solid var(--cp-ink); color: var(--cp-ink); font-weight: 700; }
.ns-roll__tick[data-cursor] { box-shadow: inset 0 -3px 0 var(--cp-focus, var(--cp-ink)); }
.ns-roll__tick[data-playing] { background: var(--cp-ink); color: var(--cp-body, var(--cp-page)); }

/* The keyboard: one key per row, white keys light, black keys dark, the root of the key bold. */
.ns-roll__keys { position: sticky; left: 0; z-index: 2; display: grid; grid-auto-rows: var(--ns-row-h); background: var(--cp-body, var(--cp-page)); }
.ns-roll__key {
  all: unset; box-sizing: border-box; height: var(--ns-row-h); padding-inline: 6px; display: flex; align-items: center; justify-content: flex-end;
  font-family: var(--cp-font-mono); font-size: 10px; line-height: 1; cursor: pointer;
  background: var(--cp-key); color: var(--cp-ink);
  border-block-end: 1px solid color-mix(in srgb, var(--cp-ink) 22%, transparent); border-inline-end: 1px solid color-mix(in srgb, var(--cp-ink) 40%, transparent);
}
.ns-roll__key.is-black { background: var(--cp-dot); color: var(--cp-oled-ink); }
.ns-roll__key.is-root { font-weight: 700; }
.ns-roll__key.is-off { font-style: italic; }
.ns-roll__key.is-cursor { box-shadow: inset 4px 0 0 var(--cp-blue-graphic, #2f6fb0); }
.ns-roll__key:hover { filter: brightness(0.93); }

.ns-roll__grid { display: grid; grid-auto-rows: var(--ns-row-h); outline: none; }
.ns-roll__grid:focus-visible { box-shadow: inset 0 0 0 var(--cp-focus-width, 2px) var(--cp-focus, currentColor); }
.ns-roll__row { display: grid; grid-template-columns: repeat(var(--ns-steps), var(--ns-step-w)); }
/* In-key rows are tinted; out-of-key rows stay plain but are just as usable. */
.ns-roll__row[data-in-key] { background: color-mix(in srgb, var(--cp-blue-graphic, #2f6fb0) 9%, transparent); }
.ns-roll__row[data-root] { background: color-mix(in srgb, var(--cp-blue-graphic, #2f6fb0) 18%, transparent); }
.ns-roll__cell {
  box-sizing: border-box; height: var(--ns-row-h); cursor: pointer;
  border-block-end: 1px solid color-mix(in srgb, var(--cp-ink) 10%, transparent);
  border-inline-start: 1px solid color-mix(in srgb, var(--cp-ink) 8%, transparent);
}
.ns-roll__cell[data-beat] { border-inline-start-color: color-mix(in srgb, var(--cp-ink) 25%, transparent); }
.ns-roll__cell[data-bar] { border-inline-start: 2px solid color-mix(in srgb, var(--cp-ink) 55%, transparent); }
.ns-roll__cell[data-col] { background: color-mix(in srgb, var(--cp-ink) 7%, transparent); }
.ns-roll__cell[data-playing] { background: color-mix(in srgb, var(--cp-ink) 16%, transparent); }
.ns-roll__cell[data-on] {
  background: var(--cp-blue-graphic, #2f6fb0);
  box-shadow: inset 0 0 0 1px var(--cp-ink);
  border-radius: 3px;
}
.ns-roll__cell[data-cursor] { outline: 2px solid var(--cp-ink); outline-offset: -2px; position: relative; z-index: 1; }
.ns-roll__grid:focus-visible .ns-roll__cell[data-cursor] { outline: 3px solid var(--cp-focus, var(--cp-ink)); }

.ns-roll__line { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 4px var(--cp-space-3, 12px); }
.ns-roll__line-label { font-weight: 600; color: var(--cp-ink); font-size: 0.9rem; }
.ns-roll__line-input {
  box-sizing: border-box; width: 100%; min-height: 36px; padding: 6px 10px; border-radius: var(--cp-radius-key, 6px);
  border: 1px solid color-mix(in srgb, var(--cp-ink) 30%, transparent); background: var(--cp-well, var(--cp-page)); color: var(--cp-ink);
  font-family: var(--cp-font-mono); font-size: 0.95rem;
}
.ns-roll__line-input:focus-visible { outline: var(--cp-focus-width, 2px) solid var(--cp-focus, currentColor); outline-offset: 1px; }
.ns-roll__line-input.is-invalid { border: 2px solid var(--cp-red, #c0392b); }
.ns-roll__problems { grid-column: 2; margin: 0; padding: 0; list-style: none; font-size: 0.875rem; color: var(--cp-ink); }
.ns-roll__bad { background: transparent; color: var(--cp-ink); font-family: var(--cp-font-mono); text-decoration: underline wavy var(--cp-red, #c0392b); text-underline-offset: 3px; font-weight: 700; }

.ns-roll__hints { margin: 0; display: flex; flex-wrap: wrap; gap: 2px var(--cp-space-3, 12px); font-size: 0.78rem; color: var(--cp-ink-muted); }
.ns-roll__hints kbd + kbd { margin-inline-start: 2px; }
.ns-roll__hints kbd { font-family: var(--cp-font-mono); font-size: 0.75rem; padding: 0 4px; border: 1px solid color-mix(in srgb, var(--cp-ink) 30%, transparent); border-radius: 3px; color: var(--cp-ink); }
.ns-roll__status { margin: 0; min-height: 1.25em; font-size: 0.875rem; color: var(--cp-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
