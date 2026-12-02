<script setup>
// The raw code editor (PLAN 3.9): the property's code shown read-only, with Edit to change it in a textarea. The stored
// Value is { t: 'raw', src } and the printer writes src as typed. Save dispatches it; Cancel drops the draft.
import { computed, ref, watch } from 'vue'
import { CpButton, CpCodeBlock, CpLink, CpTextarea } from '@coviyarce/covi-pi-1-design'

const props = defineProps({
  /** The manifest property. */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'raw', src }) or undefined. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false }
})

const label = computed(() => props.prop.label)
const src = computed(() => (props.value?.t === 'raw' ? props.value.src : ''))
const editing = ref(false)
const draft = ref('')

watch(src, (s) => {
  if (!editing.value) draft.value = s
})

function edit() {
  draft.value = src.value
  editing.value = true
}
function cancel() {
  draft.value = src.value
  editing.value = false
}
function save() {
  if (!draft.value.trim()) return
  props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'raw', src: draft.value } })
  editing.value = false
}
</script>

<template>
  <div class="ns-prop ns-prop-raw" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span class="ns-prop__label">{{ label }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code>
      </template>
      <template v-if="docsHref">
        <span aria-hidden="true"> · </span><CpLink :href="docsHref" external>Docs<span class="ns-sr-only"> for {{ label }}</span></CpLink>
      </template>
    </p>
    <CpCodeBlock v-if="!editing" :code="src" :label="`${label} code`" copyable wrap max-height="12rem" />
    <template v-else>
      <CpTextarea
        v-model="draft"
        :label="`${label} code`"
        hide-label
        :rows="6"
        autosize
        :max-rows="16"
        name="raw-code"
      />
      <div class="ns-prop__keys">
        <CpButton variant="primary" size="sm" :disabled="!draft.trim()" @click="save">Save</CpButton>
        <CpButton variant="tertiary" size="sm" @click="cancel">Cancel</CpButton>
      </div>
    </template>
    <div v-if="!editing" class="ns-prop__keys">
      <CpButton variant="secondary" size="sm" :aria-label="`Edit ${label} code`" @click="edit">Edit</CpButton>
    </div>
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; }
.ns-prop__title { margin: 0; color: var(--cp-ink); }
.ns-prop__label { font-weight: 600; }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop__keys { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cp-space-2, 8px); }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
