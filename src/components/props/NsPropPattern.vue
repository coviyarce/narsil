<script setup>
// The pattern editor (PLAN 3.9, 4.6): the mini-notation as text, and a piano that auditions a note and puts its scale
// degree into the text at the caret. Numbers are degrees of the track's key, so the piano marks the keys that are not
// in the scale and refuses to insert them. Typing is saved on Enter, on leaving the field and after a short pause;
// the tree's refusal is printed under the field.
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, unref, watch } from 'vue'
import { CpLink, CpPiano, CpTextField } from '@coviyarce/covi-pi-1-design'
import { docsUrl } from '../../core/manifest/docs.js'
import manifestDefault from '../../core/manifest/index.js'
import { print } from '../../core/print/index.js'
import { findNode, setProp } from '../../core/tree/index.js'
import { BASE_OCTAVE, degreeToNote, inScale, insertAtCaret, noteToDegree, parseKey } from './degrees.js'

const props = defineProps({
  /** The manifest property. */
  prop: { type: Object, required: true },
  nodeId: { type: String, required: true },
  /** The stored Value ({ t: 'mini', src }, or a chain, rhythm or raw one) or undefined at the default. */
  value: { type: Object, default: undefined },
  /** A store-like object: dispatch, and optionally program, manifest and engine. */
  store: { type: Object, required: true },
  /** Full URL of this property's documentation. */
  docsHref: { type: String, default: '' },
  pinned: { type: Boolean, default: false }
})

const SAVE_AFTER_MS = 700
const OCTAVES = 2
const FALLBACK_KEY = 'g:minor'
const MINI_DOCS = docsUrl('/learn/mini-notation/')

const uid = Math.random().toString(36).slice(2, 8)
const label = computed(() => props.prop.label)
const mf = computed(() => props.store.manifest ?? manifestDefault)
const programNow = () => unref(props.store.program)

// ---------------------------------------------------------------- the text

const editable = computed(() => !props.value || props.value.t === 'mini')
const stored = computed(() => {
  const v = props.value
  if (!v) return String(props.prop.default ?? '')
  if (v.t === 'mini') return v.src
  if (v.t === 'raw') return v.src
  return ''
})
const draft = ref(stored.value)
const error = ref('')
const status = ref('')
const field = ref(null)
let timer = 0

// An outside change (undo, a different node) replaces the draft; the user's own typing is already the draft.
watch(stored, (s) => {
  if (s !== draft.value) {
    draft.value = s
    error.value = ''
  }
})

const inputEl = () => field.value?.$el?.querySelector?.('input') ?? null

function save() {
  clearTimeout(timer)
  if (!editable.value || draft.value === stored.value) return
  const res = props.store.dispatch('setProp', { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'mini', src: draft.value } })
  error.value = res?.refused ?? ''
}
function onInput(text) {
  draft.value = text
  error.value = ''
  clearTimeout(timer)
  timer = setTimeout(save, SAVE_AFTER_MS)
}
onBeforeUnmount(() => clearTimeout(timer))

// ---------------------------------------------------------------- the key

/** The key of the track this pattern is in: the Key property of the track's first piece, else the manifest default. */
const keyText = computed(() => {
  const program = programNow()
  const found = program ? findNode(program, props.nodeId, mf.value) : undefined
  const head = found?.track?.chain?.head
  const v = head?.props?.key
  if (v && v.t === 'name' && typeof v.v === 'string') return v.v
  const def = head?.type === 'piece' ? mf.value.byId(head.piece)?.props.find((p) => p.name === 'key')?.default : undefined
  return typeof def === 'string' ? def : FALLBACK_KEY
})
const key = computed(() => parseKey(keyText.value))
const keyLabel = computed(() => key.value?.label ?? keyText.value)

// ---------------------------------------------------------------- the piano

const root = ref(null)
const OFF = `ns-pattern-${uid}-off`

/** The piano has no per-key slot: mark its buttons from outside, by the note each one stands for. */
function markKeys() {
  const buttons = root.value?.querySelectorAll('.cp-piano__keys button[data-index]') ?? []
  for (const el of buttons) {
    const midi = 12 * (BASE_OCTAVE + 1) + Number(el.dataset.index)
    const off = !!key.value && !inScale(midi, key.value)
    el.toggleAttribute('data-off-scale', off)
    if (off) el.setAttribute('aria-describedby', OFF)
    else el.removeAttribute('aria-describedby')
  }
}
onMounted(markKeys)
onUpdated(markKeys)
watch(key, () => nextTick(markKeys))

async function audition(degree) {
  const engine = props.store.engine
  const program = programNow()
  if (!engine?.audition || !program) return
  try {
    const set = setProp(program, mf.value, { nodeId: props.nodeId, prop: props.prop.name, value: { t: 'mini', src: String(degree) } })
    if (set.refused) return
    const track = findNode(set.program, props.nodeId, mf.value)?.track
    if (!track) return
    // Only this track is heard: the other tracks and statements stay out of the one-note snippet.
    const solo = { ...set.program, children: set.program.children.filter((c) => c.type !== 'track' || c.id === track.id) }
    await engine.audition(print(solo, mf.value, 'display'), 1)
  } catch (err) {
    status.value = `Could not play that note: ${err?.message ?? err}`
  }
}

function onNoteOn(e) {
  const k = key.value
  if (!k) {
    status.value = `Narsil does not know the key ${keyText.value} yet, so the piano cannot give a number.`
    return
  }
  const degree = noteToDegree(e.midi, k)
  const name = String(e.note ?? '').replace('♯', '#')
  if (degree === null) {
    status.value = `${name} is not in ${k.label}, so it is not added.`
    return
  }
  audition(degree)
  if (!editable.value) {
    status.value = 'This pattern is built from pieces in the tree, so it cannot be typed here.'
    return
  }
  const el = inputEl()
  const start = el?.selectionStart ?? draft.value.length
  const end = el?.selectionEnd ?? start
  const next = insertAtCaret(draft.value, start, end, String(degree))
  draft.value = next.text
  status.value = `${name} is ${degree} in ${k.label}. Added ${degree}.`
  save()
  nextTick(() => {
    const input = inputEl()
    if (input?.setSelectionRange) input.setSelectionRange(next.caret, next.caret)
  })
}
</script>

<template>
  <div ref="root" class="ns-prop ns-prop-pattern" :data-prop="prop.name">
    <p class="ns-prop__title">
      <span class="ns-prop__label">{{ label }}</span>
      <template v-if="prop.method">
        <span aria-hidden="true"> · </span><code class="ns-prop__code">{{ prop.method }}</code>
      </template>
      <template v-if="docsHref">
        <span aria-hidden="true"> · </span><CpLink :href="docsHref" external>Docs<span class="ns-sr-only"> for {{ label }}</span></CpLink>
      </template>
    </p>
    <CpTextField
      ref="field"
      class="ns-pattern__text"
      :model-value="draft"
      :label="`${label} pattern`"
      hide-label
      :readonly="!editable"
      :error="error"
      :hint="editable ? '' : 'This pattern is built from pieces in the tree.'"
      autocomplete="off"
      spellcheck="false"
      @update:model-value="onInput"
      @blur="save"
      @keydown.enter="save"
    />
    <p class="ns-prop__hint" :data-testid="'help'">
      Numbers are notes of the key: 0 is the first note. Spaces split the bar. &lt;0 4&gt; alternates each cycle.
      <CpLink :href="MINI_DOCS" external>Docs<span class="ns-sr-only"> on mini-notation</span></CpLink>
    </p>
    <p class="ns-prop__hint" data-testid="key">
      Key: {{ keyLabel }}. Keys with a dashed outline are not in the key, and are not added.
    </p>
    <span :id="OFF" class="ns-sr-only">Not in the key {{ keyLabel }}.</span>
    <CpPiano
      class="ns-pattern__piano"
      :start-octave="BASE_OCTAVE"
      :octaves="OCTAVES"
      :label="`${label} piano, key ${keyLabel}`"
      @note-on="onNoteOn"
    />
    <p class="ns-sr-only" role="status" data-testid="status">{{ status }}</p>
  </div>
</template>

<style scoped>
.ns-prop { display: grid; gap: var(--cp-space-2, 8px); align-content: start; }
.ns-prop-pattern { grid-column: 1 / -1; }
.ns-prop__title { margin: 0; color: var(--cp-ink); }
.ns-prop__label { font-weight: 600; }
.ns-prop__code { font-family: var(--cp-font-mono, monospace); }
.ns-prop__hint { margin: 0; color: var(--cp-ink-muted, inherit); font-size: 0.875em; }
.ns-pattern__text :deep(input) { font-family: var(--cp-font-mono, monospace); }
/* A key that is not in the key: a dashed outline and a strike through its label, never colour alone. */
.ns-pattern__piano :deep(button[data-off-scale]) {
  outline: 2px dashed var(--cp-ink, currentColor);
  outline-offset: -4px;
  text-decoration: line-through;
}
.ns-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
