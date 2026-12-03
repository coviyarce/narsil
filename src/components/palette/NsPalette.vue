<script setup>
// The Palette (PLAN 4.1, 4.6): snippets and pieces in plain-language groups inside a CpAccordion, each one a CpKey in
// a CpKeyPanel grid, with a filter. PRESSING a key auditions it for one bar and changes nothing in the project. The Add
// key (or pressing the same key a second time, which is also what Enter twice and a double press do) commits it, at the
// place the manifest declares. A piece that does not fit the selection is disabled, and the tree's own refusal is the
// reason shown. Details (glossary, Strudel name, Docs) are always visible for the key in focus, and also in a CpPopover.
import { computed, nextTick, onMounted, onUpdated, ref, unref, watch } from 'vue'
import { CpAccordion, CpKey, CpKeyPanel, CpLink, CpPopover, CpTextField } from '@coviyarce/covi-pi-1-design'
import { docsUrl, pickDocsBase } from '../../core/manifest/docs.js'
import manifestDefault from '../../core/manifest/index.js'
import { addPiece, createProgram, findNode, tracksOf } from '../../core/tree/index.js'
import { freezeInDev } from '../../core/tree/immutable.js'
import { snippets } from '../../core/snippets/index.js'
import { print } from '../../core/print/index.js'
import { PUBLIC_BUILD } from '../../app/build.js'

const props = defineProps({
  /** A store: program, state.selection, dispatch, select, engine and optionally manifest. */
  store: { type: Object, required: true },
  /** Defaults to store.manifest, then the app manifest. */
  manifest: { type: Object, default: undefined },
  /** Defaults to store.engine. Only audition(printed, bars) is used. */
  engine: { type: Object, default: undefined },
  /** Documentation base; when omitted, Varda is tried and strudel.cc is the fallback. */
  docsBase: { type: String, default: undefined },
  /** The public build hides the snippets that need sample packs without a clear licence (meta.public === false). */
  publicBuild: { type: Boolean, default: PUBLIC_BUILD }
})

const GROUPS = ['Instruments and kits', 'Rhythm and notes', 'Change the pattern', 'Shape the sound', 'Space', 'Mix']
const SNIPPET_GLOSSARY = {
  'kick-haus': 'A ready-made kick track: a house bass drum on every beat.',
  'kick-909': 'A ready-made kick track: a bass drum on every beat, from the Roland TR-909 kit.',
  'kick-808': 'A ready-made kick track: a bass drum on every beat, from the Roland TR-808 kit.',
  hats: 'A ready-made hi-hat track: closed hats on the offbeats.',
  clap: 'A ready-made clap track: a clap on beats 2 and 4.',
  'acid-saw': 'A ready-made acid line: a riff, a supersaw, a resonant filter with an envelope, an echo and some drive.',
  'sub-bass': 'A ready-made bass: a low note that moves, a supersaw and a resonant filter.',
  pad: 'A ready-made pad: a soft chord on a supersaw with a slow envelope and some space.',
  riser: 'A ready-made riser: white noise through a rising filter, muted until you bring it in from Perform.'
}

const uid = Math.random().toString(36).slice(2, 8)
const mf = computed(() => props.manifest ?? props.store.manifest ?? manifestDefault)
const engineOf = () => props.engine ?? props.store.engine
const programNow = () => unref(props.store.program)
const selectedId = () => props.store.state?.selection?.nodeId ?? null

const base = ref(props.docsBase)
onMounted(async () => {
  if (!props.docsBase) base.value = await pickDocsBase()
})
const href = (path) => (path ? docsUrl(path, base.value) : '')

// ---------------------------------------------------------------- what the selection allows

/** Where the selection sits, in the terms addPiece asks for. */
function placeOf(program, nodeId) {
  const f = nodeId ? findNode(program, nodeId, mf.value) : undefined
  if (!f) return {}
  const out = {}
  if (f.track) out.trackId = f.track.id
  if (f.kind === 'pattern') {
    if (f.role === 'chain') out.chainId = f.node.id
    else if (f.chain) out.chainId = f.chain.id
  } else if (f.kind === 'layer') {
    out.chainId = f.role === 'chain' ? f.node.id : f.chain?.id
  }
  const host = f.role === 'track' ? f.node.chain.head : f.role === 'head' ? f.node : null
  if (!out.chainId && host && host.type === 'piece') {
    const hp = mf.value.byId(host.piece)
    const prop = hp?.props.find((p) => p.type === 'pattern' || p.type === 'notes')
    if (prop) out.patternOf = { nodeId: host.id, prop: prop.name }
  }
  return out
}

/** The addPiece request for a piece, by the placement its manifest declares. */
function requestFor(piece, place) {
  if (piece.placement === 'new-track') return { pieceId: piece.id, ...(place.trackId ? { trackId: place.trackId } : {}) }
  if (piece.placement === 'on-track') {
    return { pieceId: piece.id, ...(place.chainId && !place.patternOf ? { chainId: place.chainId } : place.trackId ? { trackId: place.trackId } : {}) }
  }
  return { pieceId: piece.id, ...(place.chainId ? { chainId: place.chainId } : place.patternOf ? { patternOf: place.patternOf } : {}) }
}

const place = computed(() => placeOf(programNow(), selectedId()))

/** Every entry of the palette, snippets first in Instruments and kits. */
const entries = computed(() => {
  const program = programNow()
  const out = []
  for (const s of snippets) {
    if (props.publicBuild && s.meta.public === false) continue
    out.push({
      id: `snippet:${s.id}`, kind: 'snippet', snippet: s, group: GROUPS[0], label: s.meta.name,
      glossary: SNIPPET_GLOSSARY[s.id] ?? 'A ready-made track.', fn: '', aliases: [], docs: '', reason: ''
    })
  }
  for (const piece of mf.value.pieces) {
    if (piece.kind === 'global') continue
    const res = addPiece(program, mf.value, requestFor(piece, place.value))
    out.push({
      id: `piece:${piece.id}`, kind: 'piece', piece, group: piece.group, label: piece.label, glossary: piece.glossary,
      fn: piece.fn ?? '', aliases: piece.aliases ?? [], docs: piece.docs ?? piece.props.find((p) => p.docs)?.docs ?? '',
      reason: res.refused ?? ''
    })
  }
  return out
})

/** The filter text (v-model:filter). Works with or without a parent that binds it. */
const query = defineModel('filter', { type: String, default: '' })
const matches = (e, q) => [e.label, e.fn, ...e.aliases].some((t) => t && t.toLowerCase().includes(q))
const visible = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q ? entries.value.filter((e) => matches(e, q)) : entries.value
})
const groups = computed(() =>
  GROUPS.map((title) => ({ id: title, title, entries: visible.value.filter((e) => e.group === title) })).filter((g) => g.entries.length)
)
const byId = computed(() => new Map(entries.value.map((e) => [e.id, e])))

const openGroups = ref([GROUPS[0], GROUPS[2]])
const shown = computed({
  get: () => (query.value.trim() ? groups.value.map((g) => g.id) : openGroups.value),
  set: (v) => { if (!query.value.trim()) openGroups.value = v }
})

const reasonId = (e) => `ns-palette-${uid}-why-${e.id.replace(/[^a-z0-9]/gi, '-')}`
const keysOf = (g) =>
  g.entries.map((e) => ({ id: e.id, label: e.label, disabled: !!e.reason }))
const infoMessage = (e) => (e.reason ? `Not available now: ${e.reason}` : '')

// ---------------------------------------------------------------- what is current

const currentId = ref(null)
const armedId = ref(null)
const status = ref('')
const popoverOpen = ref(false)
const current = computed(() => (currentId.value ? byId.value.get(currentId.value) ?? null : null))
watch([query, selectedId], () => { armedId.value = null })

function onFocusin(group, event) {
  const index = event.target?.closest?.('[data-index]')?.dataset.index
  if (index === undefined) return
  const key = keysOf(group)[Number(index)]
  if (key && key.id !== currentId.value) currentId.value = key.id
}

// A disabled key keeps focus (aria-disabled), so it can say why. CpKeyPanel has no slot for that, so the keys are
// wired to the hidden reason elements after each render.
const root = ref(null)
function wireReasons() {
  for (const wrap of root.value?.querySelectorAll('[data-group]') ?? []) {
    const group = groups.value.find((g) => g.id === wrap.dataset.group)
    if (!group) continue
    const keys = keysOf(group)
    wrap.querySelectorAll('[data-index]').forEach((el) => {
      const e = byId.value.get(keys[Number(el.dataset.index)]?.id)
      if (e?.reason) el.setAttribute('aria-describedby', reasonId(e))
      else el.removeAttribute('aria-describedby')
    })
  }
}
onMounted(wireReasons)
onUpdated(wireReasons)

// ---------------------------------------------------------------- audition and add

async function audition(e) {
  const eng = engineOf()
  try {
    let program
    if (e.kind === 'snippet') program = e.snippet.build(mf.value, createProgram(), {}).program
    else {
      const piece = e.piece
      // A piece that starts a track is heard on an empty project; the others on the selected track (a copy).
      const target = piece.placement === 'new-track' ? createProgram() : programNow()
      const req = piece.placement === 'new-track' ? { pieceId: piece.id } : requestFor(piece, place.value)
      const res = addPiece(target, mf.value, req)
      if (res.refused) {
        status.value = res.refused
        return
      }
      program = res.program
    }
    await eng.audition(print(program, mf.value, 'display'), 1)
    status.value = `Playing ${e.label} for one bar. Press it again, or use Add, to add it to the project.`
  } catch (err) {
    status.value = `Could not play ${e.label}: ${err?.message ?? err}`
  }
}

function trackLabel(program, id) {
  return tracksOf(program).find((t) => t.id === id)?.label
}

function commit(e) {
  const store = props.store
  const program = programNow()
  const sel = place.value
  if (e.kind === 'snippet') {
    let builtId = null
    const res = store.dispatch((p, m) => {
      const built = e.snippet.build(m, p, {})
      builtId = built.trackId
      const children = [...built.program.children]
      const from = children.findIndex((c) => c.id === built.trackId)
      const after = sel.trackId ? children.findIndex((c) => c.id === sel.trackId) : -1
      if (from >= 0 && after >= 0) {
        const [track] = children.splice(from, 1)
        children.splice(after + (from < after ? 0 : 1), 0, track)
      }
      return { program: freezeInDev({ ...built.program, children }), inverse: p }
    })
    if (res.refused) status.value = res.refused
    else {
      store.select?.(builtId)
      const below = sel.trackId ? trackLabel(program, sel.trackId) : ''
      status.value = `Added ${e.label}${below ? ` below ${below}` : ''}`
    }
    return
  }
  const res = store.dispatch('addPiece', requestFor(e.piece, sel))
  if (res.refused) status.value = res.refused
  else {
    const where = sel.trackId ? trackLabel(res.program ?? program, sel.trackId) : ''
    status.value = `Added ${e.label}${where && e.piece.placement !== 'new-track' ? ` to ${where}` : ''}`
  }
}

function onPress(key) {
  const e = byId.value.get(key.id)
  if (!e || e.reason) return
  currentId.value = e.id
  if (armedId.value === e.id) {
    armedId.value = null
    commit(e)
    return
  }
  armedId.value = e.id
  audition(e)
}

function onAdd() {
  const e = current.value
  if (!e || e.reason) return
  armedId.value = null
  commit(e)
}

const addReason = computed(() => (!current.value ? 'Press a piece first.' : current.value.reason))
const addReasonId = `ns-palette-${uid}-add-why`

async function openInfo() {
  popoverOpen.value = true
  await nextTick()
}
/** Put the focus in the filter, and set its text first when one is given (the shell's Add and the command palette). */
async function focusFilter(text) {
  if (typeof text === 'string') query.value = text
  await nextTick()
  root.value?.querySelector('input')?.focus()
}
defineExpose({ openInfo, focusFilter })

/** Keys per row in a group: 3 in the narrow left column, 5 where it is wide (a 2K or larger screen). */
const keyColumns = typeof innerWidth === 'number' && innerWidth >= 1920 ? 5 : 3
</script>

<template>
  <section ref="root" class="ns-palette" aria-label="Palette">
    <CpTextField v-model="query" type="search" label="Find a piece" hint="By name, or by its Strudel name" clear-label="Clear the filter" />

    <p v-if="!groups.length" class="ns-palette__empty">Nothing matches "{{ query }}".</p>
    <CpAccordion v-else v-model="shown" :items="groups" :heading-level="3">
      <template #panel="{ item }">
        <div class="ns-palette__group" :data-group="item.id" @focusin="onFocusin(item, $event)">
          <CpKeyPanel :keys="keysOf(item)" :columns="keyColumns" semantics="grid" :label="item.title" @press="onPress" />
        </div>
      </template>
    </CpAccordion>

    <div class="ns-palette__detail" aria-label="Selected piece">
      <template v-if="current">
        <h3 class="ns-palette__name">{{ current.label }}</h3>
        <p class="ns-palette__glossary">{{ current.glossary }}</p>
        <p v-if="current.fn || current.docs" class="ns-palette__names">
          <code v-if="current.fn" class="ns-palette__code">{{ current.fn }}</code>
          <template v-if="current.fn && current.docs"><span aria-hidden="true"> · </span></template>
          <CpLink v-if="current.docs" :href="href(current.docs)" external>Docs<span class="ns-sr-only"> for {{ current.label }}</span></CpLink>
        </p>
        <p v-if="current.reason" class="ns-palette__reason">{{ infoMessage(current) }}</p>
        <div class="ns-palette__actions">
          <CpKey
            :label="'Add'"
            :aria-label="`Add ${current.label}`"
            :disabled="!!current.reason"
            :disabled-reason-id="addReasonId"
            @press="onAdd"
          />
          <CpPopover
            v-model="popoverOpen"
            :label="`About ${current.label}`"
            :title="current.label"
            variant="tertiary"
          >
            <p class="ns-palette__glossary">{{ current.glossary }}</p>
            <p v-if="current.fn" class="ns-palette__names">Strudel name: <code class="ns-palette__code">{{ current.fn }}</code></p>
            <p v-if="current.docs" class="ns-palette__names"><CpLink :href="href(current.docs)" external>Docs<span class="ns-sr-only"> for {{ current.label }}</span></CpLink></p>
            <p v-if="current.reason" class="ns-palette__reason">{{ infoMessage(current) }}</p>
          </CpPopover>
        </div>
      </template>
      <p v-else class="ns-palette__hint">Press a piece to hear it for one bar. Nothing is added until you press Add.</p>
    </div>

    <span :id="addReasonId" class="ns-sr-only">{{ addReason }}</span>
    <span v-for="e in entries.filter((x) => x.reason)" :id="reasonId(e)" :key="e.id" class="ns-sr-only">{{ infoMessage(e) }}</span>
    <p class="ns-palette__status" role="status" aria-live="polite">{{ status }}</p>
  </section>
</template>

<style>
.ns-palette { display: grid; gap: var(--cp-space-3, 12px); color: var(--cp-ink); }
.ns-palette__group { padding-block: var(--cp-space-2, 8px); }
.ns-palette__detail { display: grid; gap: var(--cp-space-2, 8px); }
.ns-palette__name { margin: 0; }
.ns-palette__glossary, .ns-palette__names, .ns-palette__reason, .ns-palette__hint, .ns-palette__empty, .ns-palette__status { margin: 0; }
.ns-palette__code { font-family: var(--cp-font-mono, monospace); }
.ns-palette__reason { font-weight: 600; }
.ns-palette__actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cp-space-3, 12px); }
.ns-palette__status { min-height: 1.5em; }
.ns-palette .ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
