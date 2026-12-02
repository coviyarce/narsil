<script setup>
// The full Voice panel (PLAN 4.4, 5.3), opened from the top bar's Voice button. A dialog with one button that asks
// the BROWSER for the microphone (no pre-permission screen of our own), then the input and output pickers, a level
// meter, the three monitor modes and the voice knobs. Full monitoring needs a one-time headphone confirmation.
//
// Props:  store       a store-like object: program (ref), dispatch, beginDrag, endDrag
//         engine      the engine: voiceState, onVoiceChange, enableMic, disableMic, inputs, outputs, setInput,
//                     setOutput, voiceLevel, onDevicesChange, acknowledgeHeadphones
//         modelValue  whether the panel is open (v-model)
// Events: update:modelValue
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CpAlert, CpButton, CpDialog, CpPatchPoint, CpSegmentedControl, CpSelect, CpStatusLight, CpStereoMeter } from '@coviyarce/covi-pi-1-design'
import NsRackKnob from '../rack/NsRackKnob.vue'
import { KNOBS, MODES, MODE_TEXT, OUTPUT_UNSUPPORTED, STATUS_LIGHT, STATUS_TEXT, STATUS_WORD } from './voiceText.js'

const props = defineProps({
  store: { type: Object, required: true },
  engine: { type: Object, required: true },
  modelValue: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])

const voice = computed(() => props.store.program.value.voice)
const mode = computed(() => voice.value.mode)

const vs = ref(props.engine.voiceState?.() ?? { status: 'off', mode: mode.value, headphonesAcknowledged: false })
const failure = ref('')
const setMode = (/** @type {string} */ m) => props.store.dispatch('setProp', { nodeId: voice.value.id, prop: 'mode', value: { t: 'name', v: m } })
const unsubVoice = props.engine.onVoiceChange?.((s) => {
  vs.value = s
  // The engine's own guard can drop the monitor to Off; keep the program in step so the control says so.
  if (s.mode && s.mode !== mode.value) setMode(s.mode)
})

const status = computed(() => vs.value.status)
const micOn = computed(() => status.value === 'on')
const busy = computed(() => status.value === 'asking')
const text = computed(() => failure.value || (status.value !== 'blocked' && vs.value.message) || STATUS_TEXT[status.value])

async function toggleMic() {
  failure.value = ''
  if (micOn.value) return props.engine.disableMic?.()
  const res = await props.engine.enableMic()
  if (res && res.ok === false && !res.blocked && res.error && vs.value.status === 'off') failure.value = res.error
}

// ------------------------------------------------------------ devices
const inputs = ref(/** @type {{ id: string, label: string }[]} */ ([]))
const outputs = ref(/** @type {{ id: string, label: string }[]} */ ([]))
const inputId = ref('')
const outputId = ref('')
const outputNote = ref('')

async function refreshDevices() {
  try {
    inputs.value = (await props.engine.inputs()) ?? []
    outputs.value = (await props.engine.outputs()) ?? []
  } catch {
    inputs.value = []
    outputs.value = []
  }
  const has = (/** @type {any[]} */ list, /** @type {string} */ id) => list.some((d) => d.id === id)
  const wantIn = inputId.value || vs.value.inputId || ''
  inputId.value = has(inputs.value, wantIn) ? wantIn : inputs.value[0]?.id ?? ''
  const wantOut = outputId.value || vs.value.outputId || ''
  outputId.value = has(outputs.value, wantOut) ? wantOut : outputs.value[0]?.id ?? ''
}
const unsubDevices = props.engine.onDevicesChange?.(refreshDevices)
watch(micOn, (on) => on && refreshDevices(), { immediate: true })

const inputOptions = computed(() => inputs.value.map((d) => ({ value: d.id, label: d.label || 'Unnamed microphone' })))
const outputOptions = computed(() => outputs.value.map((d) => ({ value: d.id, label: d.label || 'Unnamed output' })))

async function pickInput(/** @type {string} */ id) {
  inputId.value = id
  await props.engine.setInput(id)
}
async function pickOutput(/** @type {string} */ id) {
  outputId.value = id
  const ok = await props.engine.setOutput(id)
  outputNote.value = ok === false ? OUTPUT_UNSUPPORTED : ''
}

// ------------------------------------------------------------ level meter
const level = ref(-Infinity)
let timer = null
function poll() {
  level.value = micOn.value ? props.engine.voiceLevel() : -Infinity
}
onMounted(() => {
  timer = setInterval(poll, 80)
})

// ------------------------------------------------------------ monitor mode
const warning = ref(false)
const confirmRef = ref(null)
let opener = null
function onMode(/** @type {string} */ m) {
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
  const el = /** @type {any} */ (confirmRef.value)?.$el ?? confirmRef.value
  el?.focus?.()
})

onBeforeUnmount(() => {
  clearInterval(timer)
  unsubVoice?.()
  unsubDevices?.()
})
</script>

<template>
  <CpDialog :model-value="modelValue" title="Voice" size="lg" @update:model-value="emit('update:modelValue', $event)">
    <div class="ns-voicepanel">
      <div class="ns-voicepanel__status">
        <CpStatusLight :text="STATUS_WORD[status]" :status="STATUS_LIGHT[status]" size="sm" live />
        <CpButton v-if="status !== 'blocked'" variant="primary" :disabled="busy" @click="toggleMic">
          {{ micOn ? 'Turn off microphone' : status === 'off' || busy ? 'Turn on microphone' : 'Try again' }}
        </CpButton>
      </div>

      <CpAlert v-if="status === 'blocked'" class="ns-voicepanel__blocked" tone="danger" title="Microphone blocked" live="status">
        {{ STATUS_TEXT.blocked }}
      </CpAlert>
      <p v-else class="ns-voicepanel__text" role="status" data-voice-text>{{ text }}</p>

      <div v-if="micOn" class="ns-voicepanel__devices">
        <CpSelect label="Microphone" :options="inputOptions" :model-value="inputId" full-width @update:model-value="pickInput" />
        <CpSelect label="Output" :options="outputOptions" :model-value="outputId" full-width @update:model-value="pickOutput" />
        <p v-if="outputNote" class="ns-voicepanel__note" data-output-note>{{ outputNote }}</p>
      </div>

      <div class="ns-voicepanel__meter">
        <CpStereoMeter label="Mic" :left="level" :right="level" />
      </div>

      <div class="ns-voicepanel__monitor">
        <CpSegmentedControl legend="Monitor" name="ns-voicepanel-monitor" :options="MODES" :model-value="mode" @update:model-value="onMode" />
        <p class="ns-voicepanel__text" data-mode-text>{{ MODE_TEXT[mode] }}</p>
        <CpAlert v-if="warning" class="ns-voice__warning" tone="warning" title="Use headphones" live="alert">
          With speakers the microphone hears itself and howls.
          <template #action>
            <CpButton ref="confirmRef" size="sm" @click="confirmFull">I am using headphones</CpButton>
            <CpButton size="sm" variant="tertiary" @click="cancelFull">Cancel</CpButton>
          </template>
        </CpAlert>
      </div>

      <div class="ns-voicepanel__knobs">
        <NsRackKnob
          v-for="k in KNOBS"
          :key="k.name"
          :store="store"
          :node-id="voice.id"
          :name="k.name"
          :label="k.label"
          :range="k.range"
          :value="voice.props?.[k.name]"
          :fallback="k.fallback"
        />
      </div>

      <div class="ns-voicepanel__route" aria-hidden="true">
        <CpPatchPoint label="Mic" direction="in" />
        <span class="ns-voicepanel__wire"></span>
        <CpPatchPoint label="Out" direction="out" />
      </div>
    </div>
    <template #footer>
      <CpButton @click="emit('update:modelValue', false)">Done</CpButton>
    </template>
  </CpDialog>
</template>

<style>
.ns-voicepanel { display: grid; gap: var(--cp-space-4); }
.ns-voicepanel__status { display: flex; align-items: center; justify-content: space-between; gap: var(--cp-space-3); flex-wrap: wrap; }
.ns-voicepanel__text, .ns-voicepanel__note { margin: 0; color: var(--cp-ink); }
.ns-voicepanel__devices { display: grid; gap: var(--cp-space-3); grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.ns-voicepanel__devices .ns-voicepanel__note { grid-column: 1 / -1; }
.ns-voicepanel__monitor { display: grid; gap: var(--cp-space-2); }
.ns-voicepanel__knobs { display: flex; gap: var(--cp-space-4); flex-wrap: wrap; }
.ns-voicepanel__route { display: flex; align-items: center; gap: var(--cp-space-3); opacity: 0.8; }
.ns-voicepanel__wire { flex: 1; height: 3px; border-radius: 2px; background: var(--cp-ink); opacity: 0.5; }
</style>
