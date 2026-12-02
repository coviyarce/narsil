<script setup>
// A small knob for the Rack (PLAN 4.1): a macro of a piece or a Voice level. It maps the 0..1000 knob position
// through the property's curve (same maths as NsPropNumber). One drag is one undo step; a live number goes through
// the store, which writes the slider without evaluating.
import { computed } from 'vue'
import { CpKnob } from '@coviyarce/covi-pi-1-design'
import { POSITIONS, formatValue, knobStep, posToValue, valueToPos } from '../props/curve.js'
import { useKnobDrag } from './drag.js'

const props = defineProps({
  store: { type: Object, required: true },
  /** The node that holds the property (a piece, or the voice). */
  nodeId: { type: String, required: true },
  name: { type: String, required: true },
  label: { type: String, required: true },
  /** { min, max, step, curve, unit } */
  range: { type: Object, required: true },
  /** The stored Value ({ t: 'num' | 'live', v }) or undefined at the default. */
  value: { type: Object, default: undefined },
  fallback: { type: Number, default: undefined },
  color: { type: String, default: undefined }
})

const isLive = computed(() => props.value?.t === 'live')
const current = computed(() => {
  const v = props.value?.v ?? props.fallback ?? props.range.min
  return Number.isFinite(v) ? v : props.range.min
})
const pos = computed(() => Math.round(valueToPos(current.value, props.range)))
const format = (p) => formatValue(p === pos.value ? current.value : posToValue(p, props.range), props.range)

const drag = useKnobDrag(props.store)
function onKnob(p) {
  const v = posToValue(p, props.range)
  if (v === current.value) return
  const r = props.range
  const value = isLive.value ? { t: 'live', v, min: props.value.min ?? r.min, max: props.value.max ?? r.max } : { t: 'num', v }
  props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.name, value }, { coalesce: drag.active() })
}
</script>

<template>
  <div class="ns-rack-knob" :data-prop="name" @pointerdown.capture="drag.begin">
    <CpKnob
      :model-value="pos"
      :min="0"
      :max="POSITIONS"
      :step="knobStep(range)"
      :label="label"
      size="sm"
      :format="format"
      :color="color ?? (isLive ? 'green' : 'blue')"
      @update:model-value="onKnob"
    />
  </div>
</template>
