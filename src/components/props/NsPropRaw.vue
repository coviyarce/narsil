<script setup>
// The raw code editor (PLAN 3.9): the property's code shown read-only, with Edit to change it in a textarea. The stored
// Value is { t: 'raw', src } and the printer writes src as typed. Save dispatches it (an empty draft clears the code);
// Cancel drops the draft. Focus moves into the textarea on Edit and back to the Edit button on Save or Cancel.
import { computed, nextTick, ref, watch } from 'vue'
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
const editButton = ref(null)
const editor = ref(null)

watch(src, (s) => {
  if (!editing.value) draft.value = s
})

const buttonEl = (r) => r?.$el ?? r

async function edit() {
  draft.value = src.value
  editing.value = true
  await nextTick()
  editor.value?.querySelector('textarea')?.focus()
}
async function leaveEditing() {
  editing.value = false
  await nextTick()
  buttonEl(editButton.value)?.focus?.()
}
function cancel() {
  draft.value = src.value
  leaveEditing()
}
function save() {
  props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'raw', src: draft.value } })
  leaveEditing()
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
    <div v-else ref="editor" class="ns-prop__editor">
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
        <CpButton variant="primary" size="sm" @click="save">Save</CpButton>
        <CpButton variant="tertiary" size="sm" @click="cancel">Cancel</CpButton>
      </div>
    </div>
    <div v-if="!editing" class="ns-prop__keys">
      <CpButton ref="editButton" variant="secondary" size="sm" :aria-label="`Edit ${label} code`" @click="edit">Edit</CpButton>
    </div>
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; }
.ns-prop__title { margin: 0; color: var(--cp-ink); }
.ns-prop__label { font-weight: 600; }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop__editor { display: grid; gap: var(--cp-space-2, 8px); }
.ns-prop__keys { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cp-space-2, 8px); }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
