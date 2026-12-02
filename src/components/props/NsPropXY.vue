<script setup>
// Two number properties with xy 'x' and 'y' on one pad (PLAN 3.9), shown beside their knobs. Each axis runs on the
// same 0..1000 position scale and curve as its knob, so the pad and the knob always agree.
import { computed, onBeforeUnmount } from 'vue'
import { CpXYPad } from '@coviyarce/covi-pi-1-design'
import { POSITIONS, formatValue, posToValue, valueToPos } from './curve.js'

const props = defineProps({
  /** The two manifest properties. */
  xProp: { type: Object, required: true },
  yProp: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** Stored Values (or undefined at the default) for each axis. */
  xValue: { type: Object, default: undefined },
  yValue: { type: Object, default: undefined },
  /** A store-like object: dispatch, beginDrag, endDrag. */
  store: { type: Object, required: true }
})

const rangeOf = (p) => ({ min: p.min ?? 0, max: p.max ?? 1, step: p.step, curve: p.curve, unit: p.unit })
const axes = computed(() => ({ x: { def: props.xProp, r: rangeOf(props.xProp) }, y: { def: props.yProp, r: rangeOf(props.yProp) } }))
const valueOf = (axis) => {
  const a = axes.value[axis]
  const v = (axis === 'x' ? props.xValue : props.yValue)?.v ?? a.def.default ?? a.r.min
  return Number.isFinite(v) ? v : a.r.min
}
const model = computed(() => ({
  x: Math.round(valueToPos(valueOf('x'), axes.value.x.r)),
  y: Math.round(valueToPos(valueOf('y'), axes.value.y.r))
}))
const title = computed(() => `${props.xProp.label} and ${props.yProp.label}`)

const format = (pos, axis) => {
  const a = axes.value[axis]
  return formatValue(pos === model.value[axis] ? valueOf(axis) : posToValue(pos, a.r), a.r)
}

let dragging = false
function onPad(next) {
  for (const axis of ['x', 'y']) {
    if (next[axis] === model.value[axis]) continue
    const a = axes.value[axis]
    const v = posToValue(next[axis], a.r)
    if (v === valueOf(axis)) continue
    const old = axis === 'x' ? props.xValue : props.yValue
    const value = old?.t === 'live' ? { t: 'live', v, min: old.min ?? a.r.min, max: old.max ?? a.r.max } : { t: 'num', v }
    props.store.dispatch('setProp', { nodeId: props.nodeId, prop: a.def.name, value }, { coalesce: dragging })
  }
}

// One drag is one undo step (the two axes coalesce under their own keys, committed together on release).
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
  <div class="ns-prop ns-prop-xy" @pointerdown.capture="beginDrag">
    <CpXYPad
      :model-value="model"
      :label="title"
      :x-label="xProp.label"
      :y-label="yProp.label"
      :x-min="0"
      :x-max="POSITIONS"
      :y-min="0"
      :y-max="POSITIONS"
      :step="1"
      :big-step="50"
      :format="format"
      @update:model-value="onPad"
    />
  </div>
</template>
