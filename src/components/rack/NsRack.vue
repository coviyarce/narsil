<script setup>
// The Rack (PLAN 4.1): a list of regions, one strip per track in code order, then the Voice strip. It is not a
// tree: every control sits on its own strip in the page's tab order. One frame loop reads the playheads and the
// voice level from the engine (about 20 fps; 2 fps under reduced motion).
import { computed, onBeforeUnmount, onMounted, shallowRef, useId } from 'vue'
import { tracksOf } from '../../core/tree/index.js'
import NsStrip from './NsStrip.vue'
import NsVoiceStrip from './NsVoiceStrip.vue'
import { snippetHints } from './macros.js'

const props = defineProps({
  /** The store: program (a ref), state, manifest, dispatch, select, beginDrag, endDrag. */
  store: { type: Object, required: true },
  engine: { type: Object, required: true },
  /** Macro hints [{ piece, prop }]; defaults to the snippet registry's. */
  hints: { type: Array, default: () => snippetHints }
})
/** Add pressed on a strip: { trackId }. The shell opens the Palette filtered for that track. */
const emit = defineEmits(['add'])

const titleId = useId()
const tracks = computed(() => tracksOf(props.store.program.value))
const names = computed(() => props.store.program.value.meta?.displayNames ?? {})
const anySolo = computed(() => tracks.value.some((t) => t.state === 'solo'))
const selectedId = computed(() => props.store.state?.selection?.nodeId ?? null)
const errors = computed(() => props.store.state?.errors ?? {})

const heads = shallowRef(/** @type {Record<string, number>} */ ({}))
const level = shallowRef(-Infinity)

function read() {
  const next = props.engine.playheads?.() ?? {}
  const a = heads.value
  const keys = Object.keys(next)
  if (keys.length !== Object.keys(a).length || keys.some((k) => a[k] !== next[k])) heads.value = { ...next }
  const l = props.engine.voiceLevel?.() ?? -Infinity
  if (l !== level.value) level.value = l
}

read() // the first render already shows the playhead
let raf = 0
let timer = 0
onMounted(() => {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || typeof requestAnimationFrame !== 'function') {
    timer = /** @type {any} */ (setInterval(read, reduced ? 500 : 50))
    return
  }
  let last = 0
  const tick = (t) => {
    if (t - last >= 50) {
      last = t
      read()
    }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
})
onBeforeUnmount(() => {
  if (raf) cancelAnimationFrame(raf)
  clearInterval(timer)
})
</script>

<template>
  <section class="ns-rack" :aria-labelledby="titleId">
    <h2 :id="titleId" class="ns-rack__title">Rack</h2>
    <p class="ns-rack__hint">Hold Shift while pressing Mute or Solo to change at the next bar.</p>
    <ul class="ns-rack__list">
      <li v-for="t in tracks" :key="t.id" class="ns-rack__item">
        <NsStrip
          :track="t"
          :store="store"
          :hints="hints"
          :display-name="names[t.id] ?? ''"
          :selected-id="selectedId"
          :playhead="heads[t.id] ?? -1"
          :silenced-by-solo="anySolo && t.state !== 'solo'"
          :errors="errors"
          @add="emit('add', $event)"
        />
      </li>
      <li class="ns-rack__item">
        <NsVoiceStrip :store="store" :engine="engine" :level="level" />
      </li>
    </ul>
  </section>
</template>

<style>
.ns-rack { display: grid; gap: var(--cp-space-3); }
.ns-rack__title { margin: 0; font-size: var(--cp-text-h2); color: var(--cp-ink); }
.ns-rack__hint { margin: 0; color: var(--cp-ink-muted); font-size: var(--cp-text-caption); }
.ns-rack__list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--cp-space-4); }
.ns-rack__item { min-width: 0; }
</style>
