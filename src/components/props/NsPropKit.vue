<script setup>
// The kit editor (PLAN 3.9): a select of the property's kits, with Audition. The stored Value is { t: 'name', v } and
// the empty name is "None" (the printer prints the bank only when a kit is chosen). Audition plays the project for one bar.
import { computed, ref, unref } from 'vue'
import { CpButton, CpLink, CpSelect } from '@coviyarce/covi-pi-1-design'
import manifestDefault from '../../core/manifest/index.js'
import { print } from '../../core/print/index.js'
import { PUBLIC_BUILD } from '../../app/build.js'

const props = defineProps({
  /** The manifest property (type 'kit', with options { value, label }). */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'name', v }) or undefined when the property is at its default. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch, program (a ref), engine (audition), and optionally manifest. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false },
  /** The public build hides the kits marked `public: false` (they come from packs without a clear licence). */
  publicBuild: { type: Boolean, default: PUBLIC_BUILD }
})

const manifest = computed(() => props.store.manifest ?? manifestDefault)
const label = computed(() => props.prop.label)
const options = computed(() =>
  (props.prop.options ?? []).filter((o) => !(props.publicBuild && o?.public === false) || String(o.value) === current.value).map((o) => (typeof o === 'string' ? { value: o, label: o || 'None' } : { value: o.value, label: o.label }))
)
const current = computed(() => String(props.value?.v ?? props.prop.default ?? ''))
const currentLabel = computed(() => options.value.find((o) => String(o.value) === current.value)?.label ?? (current.value || 'None'))

const status = ref('')

function write(v) {
  const next = String(v ?? '')
  if (next === current.value) return
  props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'name', v: next } })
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
  <div class="ns-prop ns-prop-kit" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span class="ns-prop__value" data-testid="value">{{ currentLabel }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code>
      </template>
      <template v-if="docsHref">
        <span aria-hidden="true"> · </span><CpLink :href="docsHref" external>Docs<span class="ns-sr-only"> for {{ label }}</span></CpLink>
      </template>
    </p>
    <CpSelect
      size="sm"
      :model-value="current"
      :options="options"
      :label="label"
      full-width
      @update:model-value="write"
    />
    <div class="ns-prop__keys">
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
.ns-prop__keys { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cp-space-2, 8px); }
.ns-prop__status { margin: 0; font-size: 0.875em; color: var(--cp-ink-muted, inherit); }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
