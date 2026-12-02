<script setup>
// The scale editor (PLAN 3.9): two selects, the root (C to B, sharps included) and the mode. The stored Value is
// { t: 'name', v: 'g:minor' }: the root in lower case, a colon, then the mode name as Strudel's tonal library spells it.
import { computed } from 'vue'
import { CpLink, CpSelect } from '@coviyarce/covi-pi-1-design'

const props = defineProps({
  /** The manifest property (type 'scale'). */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'name', v: 'g:minor' }) or undefined when the property is at its default. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false }
})

const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const MODES = [
  'major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian',
  'harmonic minor', 'melodic minor', 'minor pentatonic', 'major pentatonic'
]

/** Split 'g:minor' into its root and mode. A value with no colon is read as a root with the major mode. */
function parse(text) {
  const s = String(text ?? '').trim()
  const at = s.indexOf(':')
  return at < 0 ? { root: s, mode: 'major' } : { root: s.slice(0, at), mode: s.slice(at + 1) }
}

const current = computed(() => parse(props.value?.v ?? props.prop.default ?? 'c:major'))

// A stored root or mode outside the lists (a flat, an unusual mode) stays selectable, so nothing is lost on display.
const rootOptions = computed(() => {
  const r = current.value.root
  const known = ROOTS.some((x) => x.toLowerCase() === r.toLowerCase())
  return (known ? ROOTS : [...ROOTS, r]).map((x) => ({ value: x, label: x }))
})
const modeOptions = computed(() => {
  const m = current.value.mode
  return (MODES.includes(m) ? MODES : [...MODES, m]).map((x) => ({ value: x, label: x }))
})
const rootValue = computed(() => rootOptions.value.find((o) => o.value.toLowerCase() === current.value.root.toLowerCase())?.value ?? 'C')
const modeValue = computed(() => current.value.mode)
const label = computed(() => props.prop.label)
const title = computed(() => `${current.value.root.toUpperCase()} ${current.value.mode}`)

function write(root, mode) {
  const v = `${root.toLowerCase()}:${mode}`
  if (v === `${current.value.root.toLowerCase()}:${current.value.mode}`) return
  props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'name', v } })
}
</script>

<template>
  <div class="ns-prop ns-prop-scale" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span class="ns-prop__label">{{ label }}</span>
      <span class="ns-prop__value" data-testid="value">{{ title }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code>
      </template>
      <template v-if="docsHref">
        <span aria-hidden="true"> · </span><CpLink :href="docsHref" external>Docs<span class="ns-sr-only"> for {{ label }}</span></CpLink>
      </template>
    </p>
    <div class="ns-prop__pair">
      <CpSelect
        :model-value="rootValue"
        :options="rootOptions"
        :label="`${label} root`"
        @update:model-value="(r) => write(r, modeValue)"
      />
      <CpSelect
        :model-value="modeValue"
        :options="modeOptions"
        :label="`${label} mode`"
        @update:model-value="(m) => write(rootValue, m)"
      />
    </div>
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; }
.ns-prop__title { margin: 0; color: var(--cp-ink); }
.ns-prop__label { font-weight: 600; }
.ns-prop__value { margin-inline-start: var(--cp-space-2, 8px); font-variant-numeric: tabular-nums; }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop__pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: var(--cp-space-2, 8px); }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
