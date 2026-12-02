<script setup>
// NsOled (PLAN 4.1): the screen. CpDisplay label="Narsil", the project name as title, the aside "140 BPM · G min ·
// 3.2.1" with the state word (Stop, Play, Rec) and a two-bar level with the word Clip, and in the default slot the
// code read-out above the scope. The level bars move through CSS custom properties written from the shared frame
// loop, so the DOM changes only when the Clip word does.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CpDisplay } from '@coviyarce/covi-pi-1-design'
import NsCodeReadout from './NsCodeReadout.vue'
import NsScope from './NsScope.vue'
import { subscribeFrame, throttled } from './frameLoop.js'
import { useReducedMotion } from './motion.js'

const props = defineProps({
  store: { type: Object, required: true },
  engine: { type: Object, required: true },
  /** The printer's output: { code, spans }. */
  printed: { type: Object, default: () => ({ code: '', spans: [] }) },
  /** Defaults to the project's own name and tempo. */
  projectName: { type: String, default: undefined },
  bpm: { type: Number, default: undefined },
  /** The key, for example "G min". */
  keyLabel: { type: String, default: '' },
  /** Bar.beat.step, for example "3.2.1". */
  position: { type: String, default: '' },
  recording: { type: Boolean, default: false },
  reducedMotion: { type: Boolean, default: undefined }
})

const program = computed(() => props.store.program?.value ?? props.store.program)
const name = computed(() => props.projectName ?? program.value?.meta?.name ?? 'Untitled')
const tempo = computed(() => props.bpm ?? program.value?.children?.find((c) => c.type === 'tempo')?.bpm)
const stateWord = computed(() => (props.recording ? 'Rec' : props.store.state.playing ? 'Play' : 'Stop'))
const aside = computed(() => [tempo.value ? `${tempo.value} BPM` : '', props.keyLabel, props.position].filter(Boolean).join(' · '))

const CLIP_DB = -0.5
const HOLD_MS = 1500
const reduced = useReducedMotion(() => props.reducedMotion)
const bars = ref(null)
const clip = ref(false)
let clipUntil = 0
let stop = null

const fraction = (db) => (Number.isFinite(db) ? Math.max(0, Math.min(1, (db + 60) / 60)) : 0)

function readLevels(t) {
  const { left, right } = props.engine.levels()
  bars.value?.style.setProperty('--ns-level-l', String(fraction(left)))
  bars.value?.style.setProperty('--ns-level-r', String(fraction(right)))
  if (Math.max(left, right) >= CLIP_DB) clipUntil = t + HOLD_MS
  const now = t < clipUntil
  if (now !== clip.value) clip.value = now
}
const frame = throttled(readLevels, () => (reduced() ? 500 : 0))

onMounted(() => { stop = subscribeFrame(frame) })
onBeforeUnmount(() => stop?.())
</script>

<template>
  <CpDisplay label="Narsil" class="ns-screen">
    <template #title>{{ name }}</template>
    <template #aside>
      <span class="ns-screen__aside">
        <span>{{ aside }}</span>
        <strong class="ns-screen__state">{{ stateWord }}</strong>
        <span ref="bars" class="ns-screen__level">
          <span class="ns-sr-only">Output level</span>
          <span class="ns-screen__bar ns-screen__bar--l" aria-hidden="true"></span>
          <span class="ns-screen__bar ns-screen__bar--r" aria-hidden="true"></span>
          <span class="ns-screen__clip" :class="{ 'is-clip': clip }">{{ clip ? 'Clip' : 'OK' }}</span>
        </span>
      </span>
    </template>
    <div class="ns-screen__body">
      <NsCodeReadout :printed="printed" :store="store" :engine="engine" :reduced-motion="reducedMotion" />
      <NsScope :engine="engine" :reduced-motion="reducedMotion" />
    </div>
  </CpDisplay>
</template>

<style>
.ns-screen__aside { display: inline-flex; align-items: center; gap: var(--cp-space-2); flex-wrap: wrap; }
.ns-screen__state { font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
.ns-screen__level {
  --ns-level-l: 0;
  --ns-level-r: 0;
  display: inline-grid;
  grid-template-columns: 48px auto;
  grid-template-rows: 4px 4px;
  column-gap: var(--cp-space-2);
  row-gap: 2px;
  align-items: center;
}
.ns-screen__bar { display: block; height: 4px; border-radius: 2px; background: var(--cp-oled-line); position: relative; overflow: hidden; grid-column: 1; }
.ns-screen__bar::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--cp-green-graphic);
  transform-origin: left center;
  transform: scaleX(var(--ns-level-l));
}
.ns-screen__bar--r::after { transform: scaleX(var(--ns-level-r)); }
.ns-screen__clip { grid-column: 2; grid-row: 1 / span 2; font-size: 11px; letter-spacing: 0.08em; min-width: 4ch; text-transform: uppercase; }
.ns-screen__clip.is-clip { color: var(--cp-red-graphic); font-weight: 700; }
.ns-screen__body { display: grid; gap: var(--cp-space-2); min-width: 0; }
@media (forced-colors: active) {
  .ns-screen__bar::after { background: Highlight; }
  .ns-screen__clip.is-clip { color: LinkText; text-decoration: underline; }
}
</style>
