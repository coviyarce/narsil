<script setup>
// The rhythm editor (PLAN 3.9): one CpSequencer row named after the sound token, 16 steps per bar, a bar picker
// when there is more than one bar, a token picker and a playhead. Inside a Layer the sibling drum rows show under
// it, each editing its own piece. Mute and Solo are track labels, so the sequencer's own keys are always hidden.
// The printer compresses the steps (3.6 invariant 7); this editor only writes the steps.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CpSegmentedControl, CpSelect, CpSequencer } from '@coviyarce/covi-pi-1-design'
import { findNode } from '../../core/tree/index.js'

const STEPS = 16
const BARS = [1, 2, 4]
/** The drum keys a rhythm can sound (PLAN 3.4). */
const TOKENS = ['bd', 'sd', 'hh', 'oh', 'cp', 'rim', 'lt', 'mt', 'ht', 'cr', 'rd', 'sh', 'cb', 'tb']

const props = defineProps({
  /** The manifest property. */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'rhythm', bars, token, steps }) or undefined when the property is at its default. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch, and optionally program, manifest and engine. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false },
  /** Where playheads() comes from; defaults to store.engine. */
  engine: { type: Object, default: undefined }
})

const uid = `ns-rhythm-${Math.random().toString(36).slice(2, 8)}`
const label = computed(() => props.prop.label)

const normalise = (v) => {
  const bars = BARS.includes(v?.bars) ? v.bars : 1
  const steps = Array.from({ length: bars * STEPS }, (_, i) => !!v?.steps?.[i])
  return { t: 'rhythm', bars, token: typeof v?.token === 'string' && v.token ? v.token : 'bd', steps }
}
const current = computed(() => normalise(props.value ?? props.prop.default))
const bar = ref(0)
const barShown = computed(() => Math.min(bar.value, current.value.bars - 1))
const onCount = computed(() => current.value.steps.filter(Boolean).length)

// ---- the rows: this piece, then the sibling layers when it sits inside a Layer ----
const found = computed(() => {
  const program = props.store.program?.value
  return program ? findNode(program, props.nodeId, props.store.manifest) : undefined
})
const rows = computed(() => {
  const own = { id: props.nodeId, value: current.value, own: true }
  const f = found.value
  if (!f || f.kind !== 'layer' || !f.owner) return [own]
  const slot = f.owner.piece.props[f.owner.prop]
  if (!slot || slot.t !== 'chains') return [own]
  const out = []
  for (const chain of slot.chains) {
    const piece = [chain.head, ...chain.links].find((n) => n.type === 'piece' && n.props?.[props.prop.name]?.t === 'rhythm')
    if (!piece) continue
    out.push(piece.id === props.nodeId ? own : { id: piece.id, value: normalise(piece.props[props.prop.name]), own: false })
  }
  return out.some((r) => r.own) ? out : [own]
})
/** A sibling with fewer bars loops under the bar shown. */
const startOf = (v) => (barShown.value % v.bars) * STEPS
const tracks = computed(() => rows.value.map((r) => ({ id: r.id, label: r.value.token, color: r.own ? 'green' : 'blue' })))
const model = computed(() => Object.fromEntries(rows.value.map((r) => [r.id, r.value.steps.slice(startOf(r.value), startOf(r.value) + STEPS)])))

// ---- writes: every one is a structural setProp ----
function write(nodeId, value) {
  props.store.dispatch('setProp', { nodeId, prop: props.prop.name, value })
}
function onToggle({ track, step, on }) {
  const row = rows.value.find((r) => r.id === track)
  if (!row) return
  const at = startOf(row.value) + step
  if (row.value.steps[at] === on) return
  const steps = row.value.steps.slice()
  steps[at] = on
  write(track, { ...row.value, steps })
}
function setBars(n) {
  n = Number(n)
  if (!BARS.includes(n) || n === current.value.bars) return
  const steps = Array.from({ length: n * STEPS }, (_, i) => current.value.steps[i] ?? false)
  bar.value = Math.min(bar.value, n - 1)
  write(props.nodeId, { ...current.value, bars: n, steps })
}
function setToken(token) {
  if (!token || token === current.value.token) return
  write(props.nodeId, { ...current.value, token })
}

const tokenOptions = computed(() => (TOKENS.includes(current.value.token) ? TOKENS : [current.value.token, ...TOKENS]).map((t) => ({ value: t, label: t })))
const barOptions = computed(() => Array.from({ length: current.value.bars }, (_, i) => ({ value: i, label: String(i + 1) })))
const barsOptions = BARS.map((n) => ({ value: n, label: String(n) }))

// ---- the playhead: one frame loop, stopped on unmount ----
const playhead = ref(-1)
let raf = 0
let alive = false
function tick() {
  if (!alive) return
  const eng = props.engine ?? props.store.engine
  const heads = eng?.playheads?.() ?? {}
  const trackId = found.value?.track?.id
  const p = trackId !== undefined && Number.isInteger(heads[trackId]) ? heads[trackId] : -1
  if (p !== playhead.value) playhead.value = p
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
</script>

<template>
  <div class="ns-prop ns-prop-rhythm" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span class="ns-prop__label">{{ label }}</span>
      <span class="ns-prop__value" data-testid="value">{{ current.token }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code>
      </template>
    </p>
    <div class="ns-rhythm__pickers">
      <CpSelect
        :model-value="current.token"
        :options="tokenOptions"
        :label="`${label} sound`"
        size="sm"
        @update:model-value="setToken"
      />
      <CpSegmentedControl
        :model-value="current.bars"
        :options="barsOptions"
        legend="Bars"
        size="sm"
        @update:model-value="setBars"
      />
      <CpSegmentedControl
        v-if="current.bars > 1"
        :model-value="barShown"
        :options="barOptions"
        legend="Bar shown"
        size="sm"
        @update:model-value="(n) => (bar = Number(n))"
      />
    </div>
    <CpSequencer
      :label="`${label}, ${current.bars > 1 ? `bar ${barShown + 1} of ${current.bars}` : '16 steps'}`"
      :tracks="tracks"
      :steps="STEPS"
      :model-value="model"
      :playhead="playhead"
      :show-mute-solo="false"
      @toggle-step="onToggle"
    />
    <p :id="`${uid}-count`" class="ns-prop__hint" data-testid="count">{{ onCount }} of {{ current.steps.length }} steps on</p>
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; grid-column: 1 / -1; min-width: 0; }
.ns-prop__title { margin: 0; color: var(--cp-ink); }
.ns-prop__label { font-weight: 600; }
.ns-prop__value { margin-inline-start: var(--cp-space-2, 8px); font-family: var(--cp-font-mono, monospace); }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop__hint { margin: 0; color: var(--cp-ink-muted, inherit); font-size: 0.875em; font-variant-numeric: tabular-nums; }
.ns-rhythm__pickers { display: flex; flex-wrap: wrap; align-items: end; gap: var(--cp-space-3, 12px); }
</style>
