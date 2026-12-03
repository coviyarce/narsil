<script setup>
// One track strip of the Rack (PLAN 4.1): a CpChassis region with the track's name and state word, Mute and Solo,
// two or three macro knobs, the mini step view, one tile per piece in chain order and [+ Add]. Every control is an
// ordinary button, toggle or slider in tab order; nothing interactive sits inside another interactive element.
import { computed } from 'vue'
import { CpButton, CpChassis, CpKey, CpStatusLight } from '@coviyarce/covi-pi-1-design'
import manifestDefault from '../../core/manifest/index.js'
import NsMiniSteps from './NsMiniSteps.vue'
import NsRackKnob from './NsRackKnob.vue'
import { iconFor, plusIcon } from './icons.js'
import { macrosFor, snippetHints } from './macros.js'
import { stepsOf } from './steps.js'

const props = defineProps({
  /** The TrackNode. */
  track: { type: Object, required: true },
  /** A store-like object: dispatch, beginDrag, endDrag, select and optionally manifest, program. */
  store: { type: Object, required: true },
  manifest: { type: Object, default: undefined },
  /** The selected node id (a piece), or null. */
  selectedId: { type: String, default: null },
  /** 0..15, or -1 when stopped. */
  playhead: { type: Number, default: -1 },
  /** Another track is on Solo, so this one is silent unless it is on Solo itself. */
  silencedBySolo: { type: Boolean, default: false },
  /** Macro hints [{ piece, prop }]; defaults to the snippet registry's. */
  hints: { type: Array, default: () => snippetHints },
  /** Name shown instead of the label. */
  displayName: { type: String, default: '' },
  /** Evaluation errors by node id. */
  errors: { type: Object, default: () => ({}) }
})
const emit = defineEmits(['add'])

const mf = computed(() => props.manifest ?? props.store.manifest ?? manifestDefault)
const name = computed(() => props.displayName || props.track.label)

/** Playing, Muted, Solo or Silent: a word, so the light is never the only signal. */
const word = computed(() => {
  const s = props.track.state
  if (s === 'mute') return 'Muted'
  if (s === 'solo') return 'Solo'
  return props.silencedBySolo ? 'Silent' : 'Playing'
})
const light = computed(() => ({ Playing: 'on', Muted: 'off', Solo: 'active', Silent: 'off' })[word.value])

const macros = computed(() => macrosFor(props.track, mf.value, props.hints))
const steps = computed(() => stepsOf(props.track, mf.value))
const tiles = computed(() =>
  [props.track.chain.head, ...props.track.chain.links].map((n) => {
    if (n.type === 'piece') {
      const piece = mf.value.byId(n.piece)
      return { id: n.id, label: piece?.label ?? n.piece, icon: iconFor(piece?.icon) }
    }
    return { id: n.id, label: 'Code', icon: iconFor('code') }
  })
)

function toggleState(kind, event) {
  const next = props.track.state === kind ? 'on' : kind
  // Shift holds the change for the next bar (PLAN 4.5).
  props.store.dispatch('setTrackState', { trackId: props.track.id, state: next }, event?.shiftKey ? { atNextBar: true } : {})
}
const select = (id) => props.store.select(id)
/** A press on the strip's name or on its empty area selects the track (and opens its notes in the Editor). */
function onArea(e) {
  if (e.target?.closest?.('button, input, select, textarea, a, [role="slider"], [role="spinbutton"]')) return
  select(props.track.id)
}
</script>

<template>
  <CpChassis as="section" class="ns-strip" :label="`${name} track`" :data-track="track.id" :data-selected="selectedId === track.id || undefined" @click="onArea">
    <template #header>
      <div class="ns-strip__head">
        <h3 class="ns-strip__name"><button type="button" class="ns-strip__select" :aria-pressed="selectedId === track.id" :aria-label="`Select ${name}`" @click="select(track.id)">{{ name }}</button></h3>
        <CpStatusLight :text="word" :status="light" size="sm" live />
      </div>
    </template>
    <div class="ns-strip__row">
      <div class="ns-strip__keys">
        <CpKey
          toggle
          label="Mute"
          :aria-label="`Mute ${name}`"
          led-color="orange"
          :model-value="track.state === 'mute'"
          @press="toggleState('mute', $event)"
        />
        <CpKey
          toggle
          label="Solo"
          :aria-label="`Solo ${name}`"
          led-color="blue"
          :model-value="track.state === 'solo'"
          @press="toggleState('solo', $event)"
        />
      </div>
      <div class="ns-strip__knobs">
        <NsRackKnob
          v-for="m in macros"
          :key="m.key"
          :store="store"
          :node-id="m.node.id"
          :name="m.prop.name"
          :label="`${m.piece.label} ${m.prop.label.toLowerCase()}`"
          :range="{ min: m.prop.min ?? 0, max: m.prop.max ?? 1, step: m.prop.step, curve: m.prop.curve, unit: m.prop.unit }"
          :value="m.node.props?.[m.prop.name]"
          :fallback="m.prop.default"
        />
      </div>
      <NsMiniSteps :steps="steps" :playhead="playhead" :name="name" />
    </div>
    <div class="ns-strip__row ns-strip__tiles">
      <CpKey
        v-for="t in tiles"
        :key="t.id"
        toggle
        :label="t.label"
        :glyph="t.icon"
        :led-color="errors[t.id] ? 'red' : 'blue'"
        :model-value="selectedId === t.id"
        :data-node="t.id"
        @press="select(t.id)"
      />
      <CpButton
        class="ns-strip__add"
        variant="tertiary"
        size="sm"
        :icon-start="plusIcon"
        :aria-label="`Add to ${name}`"
        @click="emit('add', { trackId: track.id })"
      >Add</CpButton>
    </div>
  </CpChassis>
</template>

<style>
.ns-strip__head { display: flex; align-items: center; justify-content: space-between; gap: var(--cp-space-3); flex-wrap: wrap; }
.ns-strip__name { margin: 0; font-size: var(--cp-text-h3, 1.125rem); color: var(--cp-ink); font-family: var(--cp-font-mono, monospace); }
.ns-strip__select { all: unset; cursor: pointer; border-radius: 4px; padding-inline: 2px; }
.ns-strip__select:hover { text-decoration: underline; }
.ns-strip__select:focus-visible { outline: var(--cp-focus-width, 2px) solid var(--cp-focus); outline-offset: 2px; }
.ns-strip__select[aria-pressed='true'] { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; }
.ns-strip[data-selected] { box-shadow: 0 0 0 2px var(--cp-blue-graphic); }
.ns-strip__row { display: flex; align-items: center; gap: var(--cp-space-4); flex-wrap: wrap; }
.ns-strip__row + .ns-strip__row { margin-top: var(--cp-space-3); }
.ns-strip__keys { display: flex; gap: var(--cp-space-2); }
.ns-strip__knobs { display: flex; gap: var(--cp-space-3); flex-wrap: wrap; }
.ns-strip__tiles { gap: var(--cp-space-2); }
.ns-strip__add { margin-inline-start: auto; }
</style>
