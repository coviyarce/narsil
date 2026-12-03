<script setup>
// The sound editor (PLAN 3.9): an endless encoder that steps through the property's options, one detent each, with the
// chosen name printed on the cap. The stored Value is { t: 'name', v }. Audition plays the project for one bar.
import { computed, onBeforeUnmount, ref, unref } from 'vue'
import { CpButton, CpEncoder, CpLink } from '@coviyarce/covi-pi-1-design'
import manifestDefault from '../../core/manifest/index.js'
import { print } from '../../core/print/index.js'

const props = defineProps({
  /** The manifest property (type 'sound', with options: names or { value, label }). */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'name', v }) or undefined when the property is at its default. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch, beginDrag, endDrag, program (a ref), engine (audition), and optionally manifest. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false }
})

const manifest = computed(() => props.store.manifest ?? manifestDefault)
const label = computed(() => props.prop.label)
const options = computed(() =>
  (props.prop.options ?? []).map((o) => (typeof o === 'string' ? { value: o, label: o } : { value: o.value, label: o.label }))
)
const n = computed(() => Math.max(options.value.length, 1))

/** The option index for a Value, wrapped so an endless encoder can run past either end. */
const wrap = (i) => ((Math.round(i) % n.value) + n.value) % n.value
const currentName = computed(() => String(props.value?.v ?? props.prop.default ?? options.value[0]?.value ?? ''))
const index = computed(() => {
  const i = options.value.findIndex((o) => String(o.value) === currentName.value)
  return i < 0 ? 0 : i
})
const labelAt = (i) => options.value[wrap(i)]?.label ?? currentName.value
const currentLabel = computed(() => options.value[index.value]?.label ?? currentName.value)

const status = ref('')

// One encoder drag is one undo step: begin on press, end on release (also when the release lands outside the encoder).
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

function onTurn(i) {
  const next = options.value[wrap(i)]
  if (!next || String(next.value) === currentName.value) return
  props.store.dispatch(
    'setProp',
    { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'name', v: String(next.value) } },
    { coalesce: dragging }
  )
}

async function audition() {
  const engine = props.store.engine
  if (!engine?.audition) return
  try {
    await engine.audition(print(unref(props.store.program), manifest.value, 'display'), 1)
    status.value = 'Playing the project for one bar.'
  } catch (err) {
    status.value = `Could not play the project: ${err?.message ?? err}`
  }
}
</script>

<template>
  <div class="ns-prop ns-prop-sound" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span class="ns-prop__label">{{ label }}</span>
      <span class="ns-prop__value" data-testid="value">{{ currentLabel }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code>
      </template>
      <template v-if="docsHref">
        <span aria-hidden="true"> · </span><CpLink :href="docsHref" external>Docs<span class="ns-sr-only"> for {{ label }}</span></CpLink>
      </template>
    </p>
    <div class="ns-prop__controls" @pointerdown.capture="beginDrag">
      <CpEncoder
        :model-value="index"
        :label="label"
        hide-label
        size="sm"
        :detents="n"
        :format="labelAt"
        color="blue"
        @update:model-value="onTurn"
      />
      <CpButton size="sm" variant="secondary" :aria-label="`Audition ${label}, ${currentLabel}`" @click="audition">Audition</CpButton>
    </div>
    <p v-if="status" class="ns-prop__status" role="status">{{ status }}</p>
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; }
.ns-prop__title { margin: 0; color: var(--cp-ink); }
.ns-prop__label { font-weight: 600; }
.ns-prop__value { margin-inline-start: var(--cp-space-2, 8px); }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop__controls { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cp-space-3, 12px); }
.ns-prop__status { margin: 0; font-size: 0.875em; color: var(--cp-ink-muted, inherit); }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
