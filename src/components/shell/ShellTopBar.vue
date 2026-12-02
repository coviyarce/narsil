<script setup>
import { ref } from 'vue'
import { CpTopBar, CpPopover, CpStatusLight, CpButton, CpCommandPalette } from '@coviyarce/covi-pi-1-design'
import { Mic, Command } from 'lucide-vue-next'

defineProps({ projectName: { type: String, default: 'Trance sketch' } })

const projectOpen = ref(false)
const paletteOpen = ref(false)
// Placeholder: the real list (Insert pieces, project actions) arrives with the Palette and Project packages.
const groups = []
</script>

<template>
  <CpTopBar brand="Narsil" main-id="main" brand-href="/app/">
    <template #actions>
      <CpPopover v-model="projectOpen" :label="`Project: ${projectName}`" :title="projectName" align="end">
        <p class="ns-pane__empty">The project menu (rename, open, save, export) arrives in the Project package.</p>
      </CpPopover>
      <span class="ns-topbar-voice">
        <CpStatusLight text="Voice off" status="off" size="sm" />
        <CpButton size="sm" :icon-start="Mic" disabled disabled-reason-id="ns-voice-reason">Voice</CpButton>
        <span id="ns-voice-reason" class="ns-sr-only">Voice arrives in the Voice package.</span>
      </span>
      <CpButton size="sm" :icon-start="Command" aria-label="Open command palette (Control or Command K)" @click="paletteOpen = true">
        Ctrl K
      </CpButton>
    </template>
  </CpTopBar>
  <CpCommandPalette v-model:open="paletteOpen" :groups="groups" label="Command palette" />
</template>
