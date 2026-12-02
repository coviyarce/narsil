<script setup>
import { ref } from 'vue'
import { CpChassis, CpTransport, CpEncoder, CpKnob, CpKey, CpSwitch } from '@coviyarce/covi-pi-1-design'

const props = defineProps({
  engine: { type: Object, required: true },
  bpm: { type: Number, default: 140 }
})
const emit = defineEmits(['update:bpm'])

const playing = ref(false)
const recording = ref(false)
const nextBar = ref(false)
const djFilter = ref(0.5)

async function setPlaying(on) {
  if (on) await props.engine.play()
  else props.engine.stop()
  playing.value = props.engine.playing
}
async function setRecording(on) {
  recording.value = on
  if (on) props.engine.startRecording()
  else await props.engine.stopRecording() // the take is saved by the Perform package
}
function stopped() {
  playing.value = false
  recording.value = false
}
function setBpm(v) {
  const bpm = Math.min(300, Math.max(40, Math.round(v)))
  emit('update:bpm', bpm)
  props.engine.setTempo(bpm)
}
</script>

<template>
  <CpChassis as="section" label="Perform" class="ns-perform">
    <div class="ns-perform__row">
      <h2 class="ns-perform__title">Perform</h2>
      <CpTransport
        :playing="playing"
        :recording="recording"
        @update:playing="setPlaying"
        @update:recording="setRecording"
        @stop="stopped"
      />
      <CpEncoder label="BPM" :model-value="bpm" :step="1" :format="(v) => String(Math.round(v))" color="blue" @update:model-value="setBpm" />
      <p class="ns-perform__pins" data-testid="pins">Pinned knobs will appear here. Pin one from the Inspector.</p>
      <CpKnob label="DJ filter" :model-value="djFilter" :min="0" :max="1" :step="0.01" disabled />
      <div class="ns-perform__group">
        <CpKey label="Kill kick" disabled disabled-reason-id="ns-perform-reason" />
        <CpKey label="Riser" toggle disabled disabled-reason-id="ns-perform-reason" />
        <CpKey label="DROP" disabled disabled-reason-id="ns-perform-reason" />
      </div>
      <CpSwitch v-model="nextBar" label="Next bar" />
    </div>
    <p id="ns-perform-reason" class="ns-perform__reason">DJ filter, Kill kick, Riser and DROP: arrives in 0.1 Perform package.</p>
  </CpChassis>
</template>
