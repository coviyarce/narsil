<script setup>
// The track reference editor (PLAN 3.9): a select of the other tracks by display name, for a duck target. The stored
// Value is { t: 'track', ref: <track id> }. "None" removes the key from the node, so nothing is printed.
import { computed, unref } from 'vue'
import { CpLink, CpSelect } from '@coviyarce/covi-pi-1-design'
import manifestDefault from '../../core/manifest/index.js'
import { findNode, tracksOf } from '../../core/tree/index.js'

const props = defineProps({
  /** The manifest property (type 'trackref'). */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'track', ref }) or undefined when no track is referenced. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch, program (a ref to the project), and optionally manifest. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false }
})

const NONE = ''
const manifest = computed(() => props.store.manifest ?? manifestDefault)
const program = computed(() => unref(props.store.program))
const label = computed(() => props.prop.label)

/** The track that holds this node: a track cannot duck itself, so it is left out of the choices. */
const ownTrackId = computed(() => {
  if (!program.value) return null
  return findNode(program.value, props.nodeId, manifest.value)?.track?.id ?? null
})
const nameOf = (t) => program.value?.meta?.displayNames?.[t.id] || t.label

const options = computed(() => {
  const others = program.value ? tracksOf(program.value).filter((t) => t.id !== ownTrackId.value) : []
  return [{ value: NONE, label: 'None' }, ...others.map((t) => ({ value: t.id, label: nameOf(t) }))]
})
const current = computed(() => (props.value?.t === 'track' && options.value.some((o) => o.value === props.value.ref) ? props.value.ref : NONE))
const currentLabel = computed(() => options.value.find((o) => o.value === current.value)?.label ?? 'None')

function write(id) {
  const next = String(id ?? NONE)
  if (next === current.value) return
  const value = next === NONE ? null : { t: 'track', ref: next }
  props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value })
}
</script>

<template>
  <div class="ns-prop ns-prop-trackref" :data-prop="prop.name">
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
    <CpSelect
      :model-value="current"
      :options="options"
      :label="label"
      :hint="options.length > 1 ? '' : 'There are no other tracks to duck.'"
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
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
