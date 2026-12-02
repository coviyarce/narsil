<script>
// Shared by every read-out on the page: one Highlight object for the playing marks (CSS Custom Highlight API).
let sharedHighlight = null
let nextId = 0
</script>

<script setup>
// NsCodeReadout (PLAN 3.8, 4.1): the generated code as real text, coloured from the printer's spans, with three
// highlight layers: the selected piece (blue outline, scrolled into view, narrowed to the focused property), the
// tokens sounding now (one frame loop shared with the scope; CSS Custom Highlight API, or class toggles on
// precomputed token elements so the DOM is not re-rendered at frame rate) and errors (red, plus the word Error in
// the status row). It is a read-out: tapping a token selects its piece, the code is edited elsewhere.
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import { subscribeFrame, throttled } from './frameLoop.js'
import { useReducedMotion } from './motion.js'
import { buildSegments, lineGroups, segmentAt, selectedRange, stepTargets } from './segments.js'

const props = defineProps({
  /** The printer's output: { code, spans }. */
  printed: { type: Object, default: () => ({ code: '', spans: [] }) },
  /** The store: state.selection, state.errors, select(nodeId, prop). */
  store: { type: Object, required: true },
  /** The engine: playingMarks(). */
  engine: { type: Object, required: true },
  /** Override prefers-reduced-motion (tests, the check page). */
  reducedMotion: { type: Boolean, default: undefined },
  /** Force the CSS Custom Highlight API on or off; by default it is used when the browser has it. */
  highlightApi: { type: Boolean, default: undefined },
  label: { type: String, default: 'Code' }
})

const hintId = `ns-code-hint-${++nextId}`
const root = ref(null)
const reduced = useReducedMotion(() => props.reducedMotion)

const segments = computed(() => buildSegments(props.printed?.code ?? '', props.printed?.spans ?? []))
const lines = computed(() => lineGroups(segments.value))
const spans = computed(() => props.printed?.spans ?? [])
const selection = computed(() => props.store.state.selection)
const errors = computed(() => props.store.state.errors ?? {})

const selected = computed(() => selectedRange(spans.value, selection.value.nodeId, selection.value.prop))

/** The class of each segment: kind colour, selected edges and error. Changes only with the code, selection, errors. */
const classes = computed(() => {
  const range = selected.value
  const bad = Object.keys(errors.value)
    .filter((id) => id !== '')
    .map((id) => selectedRange(spans.value, id, null))
    .filter(Boolean)
  const segs = segments.value
  const inSel = segs.map((s) => !!range && s.from >= range.from && s.to <= range.to)
  const first = inSel.indexOf(true)
  const last = inSel.lastIndexOf(true)
  return segs.map((s, i) => {
    const c = ['ns-code__tok', `ns-code__tok--${s.kind}`]
    if (inSel[i]) c.push('is-selected')
    if (i === first) c.push('is-selected-start')
    if (i === last && inSel[i]) c.push('is-selected-end')
    if (bad.some((r) => s.from >= r.from && s.to <= r.to)) c.push('is-error')
    return c
  })
})

const errorText = computed(() => {
  const msgs = Object.values(errors.value)
  return msgs.length ? `Error: ${msgs.join(' ')}` : ''
})

// ---- selecting ----

function select(nodeId) {
  if (nodeId) props.store.select(nodeId, null)
}

function onClick(e) {
  const el = e.target instanceof Element ? e.target.closest('[data-i]') : null
  if (!el || !root.value?.contains(el)) return
  const sel = typeof getSelection === 'function' ? getSelection() : null
  if (sel && !sel.isCollapsed && root.value.contains(sel.anchorNode)) return // the user is copying text
  select(segments.value[Number(el.dataset.i)]?.nodeId)
}

function onKeydown(e) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const ids = stepTargets(spans.value)
  if (!ids.length) return
  e.preventDefault()
  const at = ids.indexOf(selection.value.nodeId)
  const next = e.key === 'ArrowDown' ? (at < 0 ? 0 : Math.min(ids.length - 1, at + 1)) : at < 0 ? ids.length - 1 : Math.max(0, at - 1)
  select(ids[next])
}

function scrollSelectedIntoView() {
  const el = root.value?.querySelector('.is-selected-start')
  el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}
watch(selected, () => nextTick(scrollSelectedIntoView), { flush: 'post' })

// ---- playing marks ----

const useApi = () =>
  props.highlightApi ?? (typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight !== 'undefined')

let els = [] // segment elements, in segment order (precomputed after each render)
let ownRanges = []
let lit = new Set() // class-toggle fallback: indexes currently marked
let lastKey = null

function collect() {
  els = root.value ? [...root.value.querySelectorAll('[data-i]')] : []
}

function clearMarks() {
  if (sharedHighlight) for (const r of ownRanges) sharedHighlight.delete(r)
  ownRanges = []
  for (const i of lit) els[i]?.classList.remove('is-playing')
  lit = new Set()
}

function applyMarks(force = false) {
  if (!els.length && !segments.value.length) return
  const marks = props.engine.playingMarks() ?? []
  const key = marks.map((m) => `${m.span.from}:${m.span.to}`).join(',')
  if (!force && key === lastKey) return
  lastKey = key
  clearMarks()
  const segs = segments.value
  const len = segs.length ? segs[segs.length - 1].to : 0
  const ranges = marks
    .map((m) => [Math.max(0, m.span.from), Math.min(len, m.span.to)])
    .filter(([from, to]) => to > from)
  if (!ranges.length) return
  if (useApi()) {
    if (!sharedHighlight) {
      sharedHighlight = new Highlight()
      CSS.highlights.set('ns-playing', sharedHighlight)
    }
    for (const [from, to] of ranges) {
      const a = segmentAt(segs, from)
      const b = segmentAt(segs, to - 1)
      const na = els[a]?.firstChild
      const nb = els[b]?.firstChild
      if (!na || !nb) continue
      const r = document.createRange()
      r.setStart(na, from - segs[a].from)
      r.setEnd(nb, to - segs[b].from)
      sharedHighlight.add(r)
      ownRanges.push(r)
    }
  } else {
    for (const [from, to] of ranges) {
      for (let i = segmentAt(segs, from); i < segs.length && segs[i].from < to; i++) {
        if (!lit.has(i)) {
          els[i]?.classList.add('is-playing')
          lit.add(i)
        }
      }
    }
  }
}

const frame = throttled(() => applyMarks(), () => (reduced() ? 250 : 0)) // at most 4 fps under reduced motion
let stop = null

onMounted(() => {
  collect()
  applyMarks(true)
  stop = subscribeFrame(frame)
})
// A render replaces class strings and may replace text nodes: take the elements again and re-apply the marks.
onUpdated(() => {
  collect()
  for (const el of els) el.classList.remove('is-playing')
  lit = new Set()
  applyMarks(true)
})
onBeforeUnmount(() => {
  stop?.()
  clearMarks()
})
</script>

<template>
  <div class="ns-code" :data-reduced="reduced() ? 'true' : null">
    <div ref="root" class="ns-code__scroll" role="group" tabindex="0" :aria-label="label" :aria-describedby="hintId" @click="onClick" @keydown="onKeydown">
      <p :id="hintId" class="ns-sr-only">Generated code. Up and Down arrow keys move the selection between pieces. Click or tap a word to select its piece.</p>
      <pre class="ns-code__pre"><span v-for="line in lines" :key="line[0]" class="ns-code__line"><span v-for="i in line" :key="segments[i].from" :class="[classes[i], segments[i].text === '\n' && 'ns-code__nl']" :data-i="i" :data-node="segments[i].nodeId" :data-prop="segments[i].prop">{{ segments[i].text }}</span></span></pre>
    </div>
    <p class="ns-code__status" :class="{ 'is-error': errorText }" role="status">{{ errorText }}</p>
  </div>
</template>

<style>
.ns-code { display: grid; gap: var(--cp-space-1); min-width: 0; }
.ns-code__scroll {
  max-height: 220px;
  overflow: auto;
  border-radius: var(--cp-radius-sm, 4px);
  color: var(--cp-oled-ink);
  font-family: var(--cp-font-mono);
  font-size: 12px;
  line-height: 1.6;
}
.ns-code__scroll:focus-visible {
  outline: var(--cp-focus-width, 2px) solid var(--cp-focus, var(--cp-blue-graphic));
  outline-offset: var(--cp-focus-offset, 2px);
}
.ns-code__pre { margin: 0; font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
/* Long lines wrap with a hanging indent: continuation rows sit 4ch in and carry a small return arrow in the gutter.
   The arrow is a masked pseudo-element, so it is neither text nor selectable and never reaches a copy. */
.ns-code__line {
  display: block;
  position: relative;
  min-height: 1lh;
  padding-inline-start: 4ch;
  text-indent: -4ch;
}
.ns-code__line::before {
  content: '';
  position: absolute;
  inset-inline-start: 0;
  top: 1lh;
  bottom: 0;
  width: 4ch;
  background: var(--cp-oled-dim);
  opacity: 0.8;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 20'%3E%3Cpath d='M16 2v9a3 3 0 0 0 3 3h10M25 10l4 4-4 4' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") 0 0 / 4ch 1lh repeat-y;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 20'%3E%3Cpath d='M16 2v9a3 3 0 0 0 3 3h10M25 10l4 4-4 4' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") 0 0 / 4ch 1lh repeat-y;
  pointer-events: none;
}
/* The newline is hidden (the line block already breaks) but stays in the DOM, so textContent is the code. */
.ns-code__nl { display: none; }
.ns-code__tok { cursor: pointer; }
.ns-code__tok--function { color: var(--cp-blue-graphic); }
.ns-code__tok--pattern { color: var(--cp-green-graphic); }
.ns-code__tok--number { color: var(--cp-orange-graphic); }
.ns-code__tok--name, .ns-code__tok--label { color: var(--cp-oled-ink); }
.ns-code__tok--punctuation, .ns-code__tok--comment { color: var(--cp-oled-dim); }
.ns-code__tok--comment { font-style: italic; }

/* The selected piece: a blue outline drawn with edges, so it holds across line breaks. */
.ns-code__tok.is-selected {
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  background: color-mix(in srgb, var(--cp-blue-graphic) 18%, transparent);
  box-shadow: 0 1px 0 var(--cp-blue-graphic), 0 -1px 0 var(--cp-blue-graphic);
}
.ns-code__tok.is-selected-start { box-shadow: 0 1px 0 var(--cp-blue-graphic), 0 -1px 0 var(--cp-blue-graphic), -1px 0 0 var(--cp-blue-graphic); border-radius: 2px 0 0 2px; }
.ns-code__tok.is-selected-end { box-shadow: 0 1px 0 var(--cp-blue-graphic), 0 -1px 0 var(--cp-blue-graphic), 1px 0 0 var(--cp-blue-graphic); border-radius: 0 2px 2px 0; }
.ns-code__tok.is-selected-start.is-selected-end { box-shadow: 0 0 0 1px var(--cp-blue-graphic); border-radius: 2px; }

/* Errors: red and a wavy underline, so colour is not the only signal. */
.ns-code__tok.is-error { color: var(--cp-red-graphic); text-decoration: underline wavy; text-underline-offset: 3px; }

/* Playing tokens: the Highlight API paints these; the class does the same where the API is missing. */
::highlight(ns-playing) { background-color: color-mix(in srgb, var(--cp-blue-graphic) 45%, transparent); color: var(--cp-oled-ink); }
.ns-code__tok.is-playing { background: color-mix(in srgb, var(--cp-blue-graphic) 45%, transparent); color: var(--cp-oled-ink); }
@media (prefers-reduced-motion: no-preference) {
  .ns-code__tok.is-playing { text-shadow: 0 0 8px var(--cp-blue-graphic); }
}

.ns-code__status { margin: 0; min-height: 1.5em; font-family: var(--cp-font-mono); font-size: 11px; line-height: 1.5; color: var(--cp-oled-dim); }
.ns-code__status.is-error { color: var(--cp-red-graphic); font-weight: 700; }

.ns-sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }

@media (forced-colors: active) {
  .ns-code__tok.is-selected { outline: 2px solid Highlight; box-shadow: none; background: transparent; }
  .ns-code__tok.is-playing { background: Highlight; color: HighlightText; text-shadow: none; forced-color-adjust: none; }
  ::highlight(ns-playing) { background-color: Highlight; color: HighlightText; }
  .ns-code__tok.is-error { color: LinkText; }
}
</style>
