<script setup>
// The Notes property (PLAN 3.9, 4.6): the step-note grid is the editor, shown directly. A pattern the grid cannot
// show (an Add or Subtract chain, repeats, note names, raw code) is shown read-only with the reason, a Convert to
// steps button when it can be flattened into steps, and an Edit as text link to the mini-notation field.
import { computed, ref } from 'vue'
import { CpButton, CpLink } from '@coviyarce/covi-pi-1-design'
import NsStepNotes from '../notes/NsStepNotes.vue'
import NsPropPattern from './NsPropPattern.vue'
import { flattenChain, parseNotes, printNotes } from '../notes/notesModel.js'

const props = defineProps({
  /** The manifest property. */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'mini', src }, a chain or raw code) or undefined at the default. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch, and optionally program, manifest and engine. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false },
  engine: { type: Object, default: undefined }
})

const label = computed(() => props.prop.label)
const asText = ref(false)
const problem = ref('')

/** What the grid makes of the stored value: steps it can edit, steps it can convert to, or a reason. */
const plan = computed(() => {
  const v = props.value
  if (!v || v.t === 'mini') {
    const r = parseNotes(v ? v.src : String(props.prop.default ?? ''))
    return r.ok ? { kind: 'steps' } : { kind: 'text', reason: r.reason, shown: v?.src ?? '' }
  }
  if (v.t === 'chain') {
    const r = flattenChain(v)
    const pieces = (v.chain?.links ?? []).map((l) => l.piece).join(', ')
    const head = v.chain?.head?.value?.src ?? ''
    const shown = `${head} with ${pieces || 'pieces'}`
    return r.ok ? { kind: 'convert', model: r.model, shown } : { kind: 'text', reason: r.reason, shown }
  }
  if (v.t === 'raw') return { kind: 'text', reason: 'This is code, and the grid shows only numbers of the key.', shown: v.src }
  return { kind: 'text', reason: 'The grid cannot show this value.', shown: '' }
})
const editable = computed(() => plan.value.kind === 'steps')

function convert() {
  const p = plan.value
  if (p.kind !== 'convert') return
  const res = props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'mini', src: printNotes(p.model) } })
  problem.value = res?.refused ?? ''
}
</script>

<template>
  <div class="ns-prop ns-prop-notes" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span class="ns-prop__label">{{ label }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code>
      </template>
      <template v-if="docsHref">
        <span aria-hidden="true"> · </span><CpLink :href="docsHref" external>Docs<span class="ns-sr-only"> for {{ label }}</span></CpLink>
      </template>
      <template v-if="editable">
        <span aria-hidden="true"> · </span>
        <button type="button" class="ns-notes-switch" data-testid="switch-view" @click="asText = !asText">{{ asText ? 'Edit as steps' : 'Edit as text' }}</button>
      </template>
    </p>

    <template v-if="plan.kind === 'steps' && !asText">
      <NsStepNotes :prop="prop" :node-id="nodeId" :value="value" :store="store" :engine="engine" />
    </template>

    <template v-else-if="plan.kind === 'steps'">
      <NsPropPattern :prop="prop" :node-id="nodeId" :value="value" :store="store" :docs-href="''" :pinned="pinned" />
    </template>

    <template v-else>
      <div class="ns-notes-locked" data-testid="locked">
        <p class="ns-notes-locked__src"><code>{{ plan.shown }}</code></p>
        <p class="ns-prop__hint" data-testid="reason">
          <template v-if="plan.kind === 'convert'">The step grid cannot edit this pattern as it is, because it is built from pieces. Convert it to steps to edit it in the grid: the notes stay the same.</template>
          <template v-else>The step grid cannot show this pattern. {{ plan.reason }}</template>
        </p>
        <p v-if="problem" class="ns-prop__hint" role="alert">{{ problem }}</p>
        <p class="ns-notes-locked__actions">
          <CpButton v-if="plan.kind === 'convert'" size="sm" data-testid="convert" @click="convert">Convert to steps</CpButton>
          <button type="button" class="ns-notes-switch" data-testid="switch-view" @click="asText = !asText">{{ asText ? 'Hide the text' : 'Edit as text' }}</button>
        </p>
      </div>
      <NsPropPattern v-if="asText" :prop="prop" :node-id="nodeId" :value="value" :store="store" :docs-href="''" :pinned="pinned" />
    </template>
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; grid-column: 1 / -1; min-width: 0; }
.ns-prop__title { margin: 0; color: var(--cp-ink); }
.ns-prop__label { font-weight: 600; }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop__hint { margin: 0; color: var(--cp-ink-muted, inherit); font-size: 0.875em; }
.ns-notes-locked { display: grid; gap: var(--cp-space-2, 8px); padding: var(--cp-space-3, 12px); border: 1px dashed var(--cp-border, currentColor); border-radius: var(--cp-radius-sm, 4px); }
.ns-notes-locked__src { margin: 0; font-family: var(--cp-font-mono, monospace); overflow-wrap: anywhere; }
.ns-notes-locked__actions { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: var(--cp-space-3, 12px); }
.ns-notes-switch { background: none; border: 0; padding: 0; min-height: 24px; color: var(--cp-ink); font: inherit; text-decoration: underline; cursor: pointer; }
.ns-notes-switch:focus-visible { outline: var(--cp-focus-width, 2px) solid var(--cp-focus, currentColor); outline-offset: 2px; }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
