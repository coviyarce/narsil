<script setup>
// The Notes property in the Inspector (docs/NOTES-UX.md). Notes are edited in the Editor (the piano roll at the bottom
// of the centre column), not here: this shows the notes as names and a button that opens the Editor on them.
import { computed, unref } from 'vue'
import { CpButton, CpLink } from '@coviyarce/covi-pi-1-design'
import manifestDefault from '../../core/manifest/index.js'
import { findNode } from '../../core/tree/index.js'
import { exprOf, lineText, parseKey, readDirect } from '../editor/rollModel.js'

const props = defineProps({
  /** The manifest property. */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'mini', src }, a chain or raw code) or undefined at the default. */
  value: { type: Object, default: undefined },
  /** A store-like object: select, and optionally program and manifest. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false }
})

const mf = computed(() => props.store.manifest ?? manifestDefault)
const keyText = computed(() => {
  const program = unref(props.store.program)
  const node = program ? findNode(program, props.nodeId, mf.value)?.node : undefined
  const v = node?.props?.key
  return v?.t === 'name' ? v.v : String(mf.value.byId('notes')?.props.find((p) => p.type === 'scale')?.default ?? '')
})

/** The notes as names when the pattern is plain, else the pattern as it is written. */
const shown = computed(() => {
  const v = props.value
  if (!v || v.t === 'mini') {
    const r = readDirect(v ? v.src : String(props.prop.default ?? ''), parseKey(keyText.value))
    if (r.ok) return lineText(r.roll, parseKey(keyText.value))
  }
  return exprOf(v, mf.value, String(props.prop.default ?? '')) ?? 'A pattern built from code'
})

function open() {
  props.store.select?.(props.nodeId)
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('narsil:editor', { detail: { nodeId: props.nodeId } }))
}
</script>

<template>
  <div class="ns-prop ns-prop-notes" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span class="ns-prop__label">{{ prop.label }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code> or <code class="ns-prop__code">note</code>
      </template>
      <template v-if="docsHref">
        <span aria-hidden="true"> · </span><CpLink :href="docsHref" external>Docs<span class="ns-sr-only"> for {{ prop.label }}</span></CpLink>
      </template>
    </p>
    <p class="ns-prop-notes__line" data-testid="notes-line"><code>{{ shown }}</code></p>
    <p><CpButton size="sm" data-testid="open-editor" @click="open">Edit the notes in the Editor</CpButton></p>
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; grid-column: 1 / -1; min-width: 0; }
.ns-prop p { margin: 0; }
.ns-prop__title { color: var(--cp-ink); }
.ns-prop__label { font-weight: 600; }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop-notes__line { font-family: var(--cp-font-mono, monospace); overflow-wrap: anywhere; color: var(--cp-ink); }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
