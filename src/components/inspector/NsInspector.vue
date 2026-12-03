<script setup>
// The Inspector (PLAN 4.1): a chassis titled with the piece's label, its glossary line, the Strudel name in mono and
// a Docs link, then one editor per visible property. Editors are found by type: NsProp<Type>.vue in ../props.
import { computed, onMounted, ref } from 'vue'
import { CpChassis, CpLink } from '@coviyarce/covi-pi-1-design'
import { docsUrl, pickDocsBase } from '../../core/manifest/docs.js'
import manifestDefault from '../../core/manifest/index.js'

const props = defineProps({
  /** The selected PieceNode ({ id, piece, props }). */
  node: { type: Object, required: true },
  /** A store-like object: dispatch, beginDrag, endDrag, pin, unpin, and optionally isPinned and manifest. */
  store: { type: Object, required: true },
  /** Defaults to store.manifest, then the app manifest. */
  manifest: { type: Object, default: undefined },
  /** Documentation base; when omitted, Varda is tried and strudel.cc is the fallback. */
  docsBase: { type: String, default: undefined }
})

// @ts-ignore import.meta.glob is Vite's; the project's jsconfig does not load its client types.
const modules = import.meta.glob('../props/NsProp*.vue', { eager: true })
const editors = Object.fromEntries(
  Object.entries(modules).map(([path, mod]) => [path.split('/').pop().replace(/\.vue$/, ''), mod.default])
)
const editorFor = (type) => editors['NsProp' + type.charAt(0).toUpperCase() + type.slice(1)]
const XY = editors.NsPropXY

const base = ref(props.docsBase)
onMounted(async () => {
  if (!props.docsBase) base.value = await pickDocsBase()
})
const href = (path) => (path ? docsUrl(path, base.value) : '')

const mf = computed(() => props.manifest ?? props.store.manifest ?? manifestDefault)
const piece = computed(() => mf.value.byId(props.node.piece))
const visible = computed(() => (piece.value?.props ?? []).filter((p) => !p.hidden))
const titleId = `ns-insp-${Math.random().toString(36).slice(2, 8)}`

/** Two numbers marked xy 'x' and 'y' share one pad, shown beside their knobs. */
const pad = computed(() => {
  const x = visible.value.find((p) => p.type === 'number' && p.xy === 'x')
  const y = visible.value.find((p) => p.type === 'number' && p.xy === 'y')
  return x && y ? { x, y } : null
})

const pinned = (p) => !!props.store.isPinned?.(props.node.id, p.name)
const docsFor = (p) => href(p.docs ?? piece.value?.docs)

/** The read-only fallback for a type with no editor yet. */
function summary(p) {
  const v = props.node.props?.[p.name]
  if (!v) return p.default === undefined ? 'Not set' : String(p.default)
  if (v.t === 'num' || v.t === 'live') return String(v.v)
  if (v.t === 'name') return v.v
  if (v.t === 'mini') return v.src
  if (v.t === 'raw') return v.src
  if (v.t === 'rhythm') return v.token
  if (v.t === 'chain') return 'A nested chain'
  if (v.t === 'chains') return `${v.chains.length} chain${v.chains.length === 1 ? '' : 's'}`
  return 'Set'
}
</script>

<template>
  <CpChassis v-if="piece" as="section" :label="piece.label" class="ns-inspector" :data-piece="piece.id">
    <header class="ns-inspector__head">
      <h2 :id="titleId" class="ns-inspector__title">{{ piece.label }}</h2>
      <p class="ns-inspector__glossary">{{ piece.glossary }}</p>
      <p v-if="piece.fn || piece.docs" class="ns-inspector__names">
        <code v-if="piece.fn" class="ns-inspector__code">{{ piece.fn }}</code>
        <template v-if="piece.fn && piece.docs"><span aria-hidden="true"> · </span></template>
        <CpLink v-if="piece.docs" :href="href(piece.docs)" external>Docs<span class="ns-sr-only"> for {{ piece.label }}</span></CpLink>
      </p>
    </header>
    <div class="ns-inspector__props" :style="{ '--ns-n': visible.length, '--ns-np': visible.length + (pad ? 1 : 0) }">
      <template v-for="p in visible" :key="p.name">
        <component
          :is="editorFor(p.type)"
          v-if="editorFor(p.type)"
          :prop="p"
          :node-id="node.id"
          :value="node.props?.[p.name]"
          :store="store"
          :docs-href="docsFor(p)"
          :pinned="pinned(p)"
        />
        <div v-else class="ns-prop ns-prop-readonly" :data-prop="p.name">
          <p class="ns-prop__title">
            <span class="ns-prop__label">{{ p.label }}</span>
            <span class="ns-prop__value">{{ summary(p) }}</span>
            <template v-if="p.method"><span aria-hidden="true"> · </span><code>{{ p.method }}</code></template>
            <template v-if="docsFor(p)">
              <span aria-hidden="true"> · </span><CpLink :href="docsFor(p)" external>Docs<span class="ns-sr-only"> for {{ p.label }}</span></CpLink>
            </template>
          </p>
        </div>
      </template>
      <component
        :is="XY"
        v-if="pad && XY"
        :x-prop="pad.x"
        :y-prop="pad.y"
        :node-id="node.id"
        :x-value="node.props?.[pad.x.name]"
        :y-value="node.props?.[pad.y.name]"
        :store="store"
      />
    </div>
  </CpChassis>
</template>

<style scoped>
.ns-inspector__head { display: grid; gap: var(--cp-space-2, 8px); margin-block-end: var(--cp-space-3, 12px); color: var(--cp-ink); }
.ns-inspector__title { margin: 0; }
.ns-inspector__glossary, .ns-inspector__names { margin: 0; }
@media (max-height: 900px) {
  .ns-inspector__head { gap: var(--cp-space-1, 4px); margin-block-end: var(--cp-space-2, 8px); }
  .ns-inspector__glossary { font-size: 0.875rem; line-height: 1.4; }
}
.ns-inspector__code { font-family: var(--cp-font-mono, monospace); }
.ns-inspector__props { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: var(--cp-space-4, 16px); }
/* From 1920 px wide every property of a piece sits in one row when each cell can keep 6.5rem; otherwise it wraps. */
@media (min-width: 1920px) {
  .ns-inspector__props {
    gap: var(--cp-space-4, 16px) var(--cp-space-3, 12px);
    grid-template-columns: repeat(auto-fit, minmax(max(6.5rem, calc((100% - (var(--ns-n, 1) - 1) * var(--cp-space-3, 12px)) / var(--ns-n, 1))), 1fr));
  }
}
/* From 2200 px the XY pad joins the row as one more cell. */
@media (min-width: 2200px) {
  .ns-inspector__props {
    grid-template-columns: repeat(auto-fit, minmax(max(6.5rem, calc((100% - (var(--ns-np, 1) - 1) * var(--cp-space-3, 12px)) / var(--ns-np, 1))), 1fr));
  }
}
.ns-prop__label { font-weight: 600; }
.ns-prop__value { margin-inline-start: var(--cp-space-2, 8px); }
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
