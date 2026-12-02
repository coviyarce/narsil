<script setup>
// The Voice strip (PLAN 4.1, 5.3): always the last strip. Voice toggle (the microphone), monitor mode, Level, Echo,
// Space and a stereo meter. The voice is not code: monitor mode and the three knobs are written to the program's
// voice node, and the store forwards them to the engine. Full monitoring needs a one-time headphone confirmation.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { CpAlert, CpButton, CpChassis, CpKey, CpSegmentedControl, CpStatusLight, CpStereoMeter } from '@coviyarce/covi-pi-1-design'
import NsRackKnob from './NsRackKnob.vue'

const props = defineProps({
  /** A store-like object: program, dispatch, beginDrag, endDrag. */
  store: { type: Object, required: true },
  /** The engine: voiceState, onVoiceChange, enableMic, disableMic, acknowledgeHeadphones. */
  engine: { type: Object, required: true },
  /** Input level in dBFS, from the Rack's frame loop. */
  level: { type: Number, default: -Infinity }
})

const FALLBACK = { level: 1, echo: 0.3, space: 0.4 }
const RANGE = { min: 0, max: 1, step: 0.01 }
const MODES = [
  { value: 'off', label: 'Off' },
  { value: 'wet', label: 'Wet only' },
  { value: 'full', label: 'Full' }
]
const STATUS_WORD = { off: 'Off', asking: 'Asking', on: 'Live', blocked: 'Blocked', notfound: 'No microphone', error: 'Error' }
const STATUS_LIGHT = { off: 'off', asking: 'info', on: 'on', blocked: 'error', notfound: 'error', error: 'error' }
const FAILURE = {
  blocked: 'The microphone is blocked for this site. Open the site settings from the lock icon in the address bar, allow the microphone, and reload.',
  notfound: 'No microphone was found.',
  error: 'The microphone could not be turned on.'
}

const voice = computed(() => props.store.program.value.voice)
const mode = computed(() => voice.value.mode)

const vs = ref(props.engine.voiceState?.() ?? { status: 'off', mode: mode.value, headphonesAcknowledged: false })
const failure = ref('')
const unsubscribe = props.engine.onVoiceChange?.((s) => {
  vs.value = s
  // The engine's own guard can drop the monitor to Off; keep the program in step so the control says so.
  if (s.mode && s.mode !== mode.value) props.store.dispatch('setProp', { nodeId: voice.value.id, prop: 'mode', value: { t: 'name', v: s.mode } })
})
onBeforeUnmount(() => unsubscribe?.())

const status = computed(() => vs.value.status)
const micOn = computed(() => status.value === 'on' || status.value === 'asking')
const message = computed(() => failure.value || (['blocked', 'notfound', 'error'].includes(status.value) ? vs.value.message || FAILURE[status.value] : ''))

async function toggleMic() {
  failure.value = ''
  if (micOn.value) {
    props.engine.disableMic?.()
    return
  }
  const res = await props.engine.enableMic()
  if (res && res.ok === false) failure.value = res.error || (res.blocked ? FAILURE.blocked : FAILURE.error)
}

const setMode = (m) => props.store.dispatch('setProp', { nodeId: voice.value.id, prop: 'mode', value: { t: 'name', v: m } })

// Full is held back until the one-time headphone warning is confirmed.
const warning = ref(false)
const confirmRef = ref(null)
let opener = null
function onMode(m) {
  if (m === mode.value) return
  if (m === 'full' && !vs.value.headphonesAcknowledged) {
    opener = document.activeElement
    warning.value = true
    return
  }
  setMode(m)
}
function confirmFull() {
  props.engine.acknowledgeHeadphones()
  warning.value = false
  setMode('full')
}
function cancelFull() {
  warning.value = false
  nextTick(() => /** @type {HTMLElement | null} */ (opener)?.focus?.())
}
watch(warning, async (on) => {
  if (!on) return
  await nextTick()
  const el = confirmRef.value?.$el ?? confirmRef.value
  el?.focus?.()
})
</script>

<template>
  <CpChassis as="section" class="ns-strip ns-strip--voice" label="Voice">
    <template #header>
      <div class="ns-strip__head">
        <h3 class="ns-strip__name">Voice</h3>
        <CpStatusLight :text="STATUS_WORD[status]" :status="STATUS_LIGHT[status]" size="sm" live />
      </div>
    </template>
    <div class="ns-strip__row">
      <CpKey toggle label="Voice" aria-label="Voice microphone" led-color="green" :model-value="micOn" @press="toggleMic" />
      <CpSegmentedControl
        class="ns-voice__mode"
        legend="Monitor"
        size="sm"
        name="ns-voice-monitor"
        :options="MODES"
        :model-value="mode"
        @update:model-value="onMode"
      />
      <div class="ns-strip__knobs">
        <NsRackKnob
          v-for="k in ['level', 'echo', 'space']"
          :key="k"
          :store="store"
          :node-id="voice.id"
          :name="k"
          :label="k === 'level' ? 'Level' : k === 'echo' ? 'Echo' : 'Space'"
          :range="RANGE"
          :value="voice.props?.[k]"
          :fallback="FALLBACK[k]"
        />
      </div>
      <CpStereoMeter class="ns-voice__meter" label="Voice" :left="level" :right="level" />
    </div>
    <p class="ns-voice__message" role="status">{{ message }}</p>
    <CpAlert v-if="warning" class="ns-voice__warning" tone="warning" title="Use headphones" live="alert">
      With speakers the microphone hears itself and howls.
      <template #action>
        <CpButton ref="confirmRef" size="sm" @click="confirmFull">I am using headphones</CpButton>
        <CpButton size="sm" variant="tertiary" @click="cancelFull">Cancel</CpButton>
      </template>
    </CpAlert>
  </CpChassis>
</template>

<style>
.ns-voice__meter { min-width: 220px; }
.ns-voice__message { margin: 0; color: var(--cp-ink); }
.ns-voice__message:not(:empty) { margin-top: var(--cp-space-2); }
.ns-voice__warning { margin-top: var(--cp-space-3); }
</style>
