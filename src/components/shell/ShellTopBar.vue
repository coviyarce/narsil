<script setup>
// The top bar: brand, the Project button (dialog), the Voice button (panel with its status light), the command palette
// (Ctrl or Cmd K, handled by CpCommandPalette) and About. The dialogs are owned here; "add a piece" is handed up.
import { computed, onBeforeUnmount, ref } from 'vue'
import { CpTopBar, CpStatusLight, CpButton, CpCommandPalette, CpSegmentedControl } from '@coviyarce/covi-pi-1-design'
import { Mic, Command, FolderOpen, Info } from 'lucide-vue-next'
import NsVoicePanel from '../voice/NsVoicePanel.vue'
import NsProjectDialog from '../project/NsProjectDialog.vue'
import NsAbout from '../project/NsAbout.vue'
import { createCommands } from '../project/NsCommands.js'
import { STATUS_LIGHT, STATUS_WORD } from '../voice/voiceText.js'
import { applyDensity, readDensity } from '../../app/density.js'

const props = defineProps({
  store: { type: Object, required: true },
  engine: { type: Object, required: true },
  manifest: { type: Object, required: true },
  /** Where the store autosaves, and under which key (the Project dialog writes there before store.load()). */
  storage: { type: Object, default: undefined },
  storageKey: { type: String, default: undefined }
})
/** palette: open the Palette with this piece found; say: a sentence for the screen reader. */
const emit = defineEmits(['palette', 'say'])

const projectOpen = ref(false)
const voiceOpen = ref(false)
const aboutOpen = ref(false)
const paletteOpen = ref(false)

const commands = createCommands({
  store: props.store,
  manifest: props.manifest,
  actions: {
    openPalette: (pieceId) => emit('palette', pieceId),
    openProject: () => { projectOpen.value = true },
    openAbout: () => { aboutOpen.value = true },
    openVoice: () => { voiceOpen.value = true }
  }
})
const groups = computed(() => commands.groups())
function onSelect(item) {
  paletteOpen.value = false
  const res = commands.run(item.id)
  if (!res.ok) emit('say', res.message)
}

// Comfortable or Compact: data-density on <html> plus localStorage (src/app/density.js); the default is Compact.
const DENSITY_OPTIONS = [
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'compact', label: 'Compact' }
]
const density = ref(readDensity())
function onDensity(value) {
  density.value = applyDensity(value)
  emit('say', `${density.value === 'compact' ? 'Compact' : 'Comfortable'} density.`)
}

const voice = ref(props.engine.voiceState?.() ?? { status: 'off' })
const off = props.engine.onVoiceChange?.((s) => { voice.value = s })
onBeforeUnmount(() => off?.())
</script>

<template>
  <CpTopBar brand="Narsil" main-id="main" brand-href="/app/">
    <template #actions>
      <CpButton size="sm" :icon-start="FolderOpen" @click="projectOpen = true">Project</CpButton>
      <span class="ns-topbar-voice">
        <CpStatusLight :text="`Voice ${STATUS_WORD[voice.status].toLowerCase()}`" :status="STATUS_LIGHT[voice.status]" size="sm" />
        <CpButton size="sm" :icon-start="Mic" @click="voiceOpen = true">Voice</CpButton>
      </span>
      <CpButton size="sm" :icon-start="Command" aria-label="Open command palette (Control or Command K)" @click="paletteOpen = true">
        Ctrl K
      </CpButton>
      <CpSegmentedControl
        class="ns-topbar-density"
        legend="Density"
        hide-legend
        size="sm"
        name="ns-density"
        :options="DENSITY_OPTIONS"
        :model-value="density"
        @update:model-value="onDensity"
      />
      <CpButton size="sm" variant="tertiary" :icon-start="Info" @click="aboutOpen = true">About</CpButton>
    </template>
  </CpTopBar>
  <CpCommandPalette v-model:open="paletteOpen" :groups="groups" label="Command palette" @select="onSelect" />
  <NsVoicePanel v-model="voiceOpen" :store="store" :engine="engine" />
  <NsProjectDialog
    v-model="projectOpen"
    :store="store"
    :manifest="manifest"
    :storage="storage"
    :storage-key="storageKey"
  />
  <NsAbout v-model="aboutOpen" />
</template>
