<script setup>
// The right column: the screen (NsOled: code with its highlights, scope, state word) and the output meter as its own glass.
import { onBeforeUnmount, onMounted, reactive } from 'vue'
import { CpStereoMeter } from '@coviyarce/covi-pi-1-design'
import NsOled from '../oled/NsOled.vue'

const props = defineProps({
  store: { type: Object, required: true },
  engine: { type: Object, required: true },
  /** The printer's output: { code, spans }. */
  printed: { type: Object, required: true },
  keyLabel: { type: String, default: '' },
  recording: { type: Boolean, default: false }
})

const out = reactive({ left: -Infinity, right: -Infinity })
let raf = 0
function frame() {
  const l = props.engine.levels()
  if (l.left !== out.left) out.left = l.left
  if (l.right !== out.right) out.right = l.right
  raf = requestAnimationFrame(frame)
}
onMounted(() => { raf = requestAnimationFrame(frame) })
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <div class="ns-oled">
    <h2 class="ns-pane__title">Screen</h2>
    <NsOled :store="store" :engine="engine" :printed="printed" :key-label="keyLabel" :recording="recording" />
    <CpStereoMeter label="Output" :left="out.left" :right="out.right" />
  </div>
</template>
