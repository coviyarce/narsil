<script setup>
// The number editor (PLAN 3.9): a knob on a 0..1000 position scale mapped through the property's curve, exact
// entry, a Live toggle (num <-> live) and a Pin to Perform key. The code holds the real value; the knob never does.
import { computed, onBeforeUnmount } from 'vue'
import { CpKey, CpKnob, CpLink, CpNumberField, CpToggleButton } from '@coviyarce/covi-pi-1-design'
import { POSITIONS, formatValue, knobStep, posToValue, valueToPos } from './curve.js'

const props = defineProps({
  /** The manifest property. */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'num' | 'live', v }) or undefined when the property is at its default. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch, beginDrag, endDrag, pin, unpin. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false }
})

const range = computed(() => ({
  min: props.prop.min ?? 0,
  max: props.prop.max ?? 1,
  step: props.prop.step,
  curve: props.prop.curve,
  unit: props.prop.unit
}))
const isLive = computed(() => props.value?.t === 'live')
const current = computed(() => {
  const v = props.value?.v ?? props.prop.default ?? range.value.min
  return Number.isFinite(v) ? v : range.value.min
})
const pos = computed(() => Math.round(valueToPos(current.value, range.value)))
const text = computed(() => formatValue(current.value, range.value))
const uid = `ns-num-${Math.random().toString(36).slice(2, 8)}`
const label = computed(() => props.prop.label)

/** The knob prints the real value; at the knob's own position that is the stored value, not a rounded neighbour. */
const knobFormat = (p) => formatValue(p === pos.value ? current.value : posToValue(p, range.value), range.value)

let dragging = false
function write(v, coalesce = false) {
  const r = range.value
  const value = isLive.value
    ? { t: 'live', v, min: props.value.min ?? r.min, max: props.value.max ?? r.max }
    : { t: 'num', v }
  props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value }, { coalesce })
}

function onKnob(p) {
  const v = posToValue(p, range.value)
  if (v !== current.value) write(v, dragging)
}
function onField(v) {
  if (Number.isFinite(v) && v !== current.value) write(v)
}
function setLive(on) {
  if (on === isLive.value) return
  const r = range.value
  const value = on ? { t: 'live', v: current.value, min: r.min, max: r.max } : { t: 'num', v: current.value }
  props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value })
}
function setPin(on) {
  if (on === props.pinned) return
  if (on) props.store.pin(props.nodeId, props.prop.name)
  else props.store.unpin(props.nodeId, props.prop.name)
}

// One drag is one undo step: begin on press, end on release (also when the release lands outside the knob).
function endDrag() {
  if (!dragging) return
  dragging = false
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  props.store.endDrag()
}
function beginDrag(event) {
  if (dragging || (event.button ?? 0) > 0) return
  dragging = true
  props.store.beginDrag()
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}
onBeforeUnmount(endDrag)
</script>

<template>
  <div class="ns-prop ns-prop-number" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span class="ns-prop__label">{{ label }}</span>
      <span class="ns-prop__value" data-testid="value">{{ text }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code>
      </template>
      <template v-if="docsHref">
        <span aria-hidden="true"> · </span><CpLink :href="docsHref" external>Docs<span class="ns-sr-only"> for {{ label }}</span></CpLink>
      </template>
    </p>
    <div class="ns-prop__controls" @pointerdown.capture="beginDrag">
      <CpKnob
        :model-value="pos"
        :min="0"
        :max="POSITIONS"
        :step="knobStep(range)"
        :label="label"
        hide-label
        size="sm"
        :format="knobFormat"
        :color="isLive ? 'green' : 'blue'"
        @update:model-value="onKnob"
      />
    </div>
    <CpNumberField
      :model-value="current"
      :label="`${label} value`"
      hide-label
      size="sm"
      :min="range.min"
      :max="range.max"
      :step="range.step ?? 1"
      @update:model-value="onField"
    >
      <template v-if="prop.unit" #suffix>{{ prop.unit }}</template>
    </CpNumberField>
    <div v-if="prop.live" class="ns-prop__keys">
      <CpToggleButton
        :model-value="isLive"
        :aria-label="`Live ${label}`"
        size="sm"
        @update:model-value="setLive"
      >Live</CpToggleButton>
      <CpKey
        toggle
        label="Pin"
        :aria-label="`Pin ${label} to Perform`"
        :model-value="pinned"
        :disabled="!isLive && !pinned"
        :disabled-reason-id="`${uid}-why`"
        @update:model-value="setPin"
      />
      <span v-if="!isLive && !pinned" :id="`${uid}-why`" class="ns-prop__hint">Turn Live on to pin.</span>
    </div>
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; }
.ns-prop__title { margin: 0; color: var(--cp-ink); }
@media (max-height: 900px) {
  .ns-prop__title { font-size: 0.85rem; line-height: 1.35; }
}
.ns-prop__label { font-weight: 600; }
.ns-prop__value { margin-inline-start: var(--cp-space-2, 8px); font-variant-numeric: tabular-nums; }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop__keys { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cp-space-2, 8px); }
.ns-prop__hint { color: var(--cp-ink-muted, inherit); font-size: 0.875em; }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
