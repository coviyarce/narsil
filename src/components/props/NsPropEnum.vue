<script setup>
// The enum editor (PLAN 3.9): a detented knob when the property has 8 options or fewer, a select when it has more.
// The stored Value is { t: 'name', v } holding the option's value as a string; the printer quotes it.
import { computed, onBeforeUnmount } from 'vue'
import { CpKnob, CpLink, CpSelect } from '@coviyarce/covi-pi-1-design'

const props = defineProps({
  /** The manifest property (type 'enum', with options). */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'name', v }) or undefined when the property is at its default. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch, beginDrag, endDrag. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false }
})

/** Above this many options a detented knob is too crowded to tell apart; a select takes over. */
const KNOB_MAX = 8

const options = computed(() =>
  (props.prop.options ?? []).map((o) => (typeof o === 'string' ? { value: o, label: o } : { value: o.value, label: o.label }))
)
const useKnob = computed(() => options.value.length <= KNOB_MAX)
const current = computed(() => {
  const v = props.value?.v ?? props.prop.default ?? options.value[0]?.value ?? ''
  return String(v)
})
const currentLabel = computed(() => options.value.find((o) => String(o.value) === current.value)?.label ?? current.value)
const label = computed(() => props.prop.label)

// One knob drag is one undo step: begin on press, end on release (also when the release lands outside the knob).
let dragging = false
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

function write(v) {
  const next = String(v)
  if (next === current.value) return
  props.store.dispatch(
    'setProp',
    { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'name', v: next } },
    { coalesce: dragging }
  )
}
</script>

<template>
  <div class="ns-prop ns-prop-enum" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span v-if="useKnob" class="ns-prop__label">{{ label }}</span>
      <span class="ns-prop__value" data-testid="value">{{ currentLabel }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code>
      </template>
      <template v-if="docsHref">
        <span aria-hidden="true"> · </span><CpLink :href="docsHref" external>Docs<span class="ns-sr-only"> for {{ label }}</span></CpLink>
      </template>
    </p>
    <div v-if="useKnob" class="ns-prop__controls" @pointerdown.capture="beginDrag">
      <CpKnob
        :model-value="current"
        :options="options"
        :label="label"
        hide-label
        size="sm"
        color="blue"
        @update:model-value="write"
      />
    </div>
    <CpSelect
      size="sm"
      v-else
      :model-value="current"
      :options="options"
      :label="label"
      full-width
      @update:model-value="write"
    />
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; }
.ns-prop__title { margin: 0; color: var(--cp-ink); }
.ns-prop__label { font-weight: 600; }
.ns-prop__value { margin-inline-start: var(--cp-space-2, 8px); }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop__controls { display: flex; }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
