<script setup>
// The mini step view (PLAN 4.1): 16 dots that follow the pattern and the playhead. The dots are decorative
// (aria-hidden); the text alternative says how many steps are on. On is a filled dot, off a hollow one, and the
// playhead a ring around the dot, so no state depends on colour.
import { computed } from 'vue'
import { stepsText } from './steps.js'

const props = defineProps({
  /** 16 booleans. */
  steps: { type: Array, required: true },
  /** 0..15 within the bar, -1 when stopped. */
  playhead: { type: Number, default: -1 },
  /** Names the track in the text alternative: "acid: 4 of 16 steps on". */
  name: { type: String, default: '' }
})
const text = computed(() => `${props.name ? `${props.name}: ` : ''}${stepsText(props.steps)}`)
</script>

<template>
  <div class="ns-steps">
    <span class="ns-steps__dots" aria-hidden="true">
      <span
        v-for="(on, i) in steps"
        :key="i"
        class="ns-steps__dot"
        :class="{ 'is-on': on, 'is-head': i === playhead, 'is-beat': i % 4 === 0 }"
      />
    </span>
    <span class="ns-steps__text">{{ text }}</span>
  </div>
</template>

<style>
.ns-steps { position: relative; display: inline-block; }
.ns-steps__dots { display: inline-grid; grid-template-columns: repeat(16, 10px); gap: 4px; align-items: center; }
.ns-steps__dot { box-sizing: border-box; width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--cp-ink-muted); background: transparent; }
.ns-steps__dot.is-beat { border-color: var(--cp-ink); }
.ns-steps__dot.is-on { background: var(--cp-ink); border-color: var(--cp-ink); }
.ns-steps__dot.is-head { outline: 2px solid var(--cp-blue-graphic); outline-offset: 2px; }
.ns-steps__text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (forced-colors: active) {
  .ns-steps__dot { border-color: CanvasText; }
  .ns-steps__dot.is-on { background: CanvasText; }
  .ns-steps__dot.is-head { outline-color: Highlight; }
}
@media (max-width: 640px) {
  .ns-steps__dots { grid-template-columns: repeat(8, 10px); row-gap: 6px; }
}
</style>
