<script setup>
import { onBeforeUnmount, onMounted, reactive } from 'vue'
import { CpDisplay, CpStereoMeter } from '@coviyarce/covi-pi-1-design'

const props = defineProps({
  engine: { type: Object, required: true },
  projectName: { type: String, default: 'Trance sketch' },
  bpm: { type: Number, default: 140 }
})

const out = reactive({ left: -Infinity, right: -Infinity })
let raf = 0
function frame() {
  const l = props.engine.levels()
  out.left = l.left
  out.right = l.right
  raf = requestAnimationFrame(frame)
}
onMounted(() => { raf = requestAnimationFrame(frame) })
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <div class="ns-oled">
    <h2 class="ns-pane__title">Screen</h2>
    <CpDisplay label="Narsil">
      <template #title>{{ projectName }}</template>
      <template #aside>{{ bpm }} BPM · G min</template>
      <div class="ns-oled__screen">
        <p class="ns-oled__code">The code Narsil writes for you will appear here, one line per piece.</p>
        <div class="ns-oled__scope" data-testid="scope">Live sound wave</div>
      </div>
    </CpDisplay>
    <CpStereoMeter label="Output" :left="out.left" :right="out.right" />
  </div>
</template>
