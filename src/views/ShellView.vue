<script setup>
// The 0.1 desktop shell (PLAN 4.2): top bar, three columns in nested splitters, Perform bar. Regions are placeholders
// that later packages fill; the engine is injected so tests and the app use the same code.
import { ref } from 'vue'
import { CpSplitter } from '@coviyarce/covi-pi-1-design'
import ShellTopBar from '../components/shell/ShellTopBar.vue'
import PanePlaceholder from '../components/shell/PanePlaceholder.vue'
import ShellOledColumn from '../components/shell/ShellOledColumn.vue'
import ShellPerformBar from '../components/shell/ShellPerformBar.vue'

defineProps({ engine: { type: Object, required: true } })

const projectName = 'Trance sketch'
const bpm = ref(140)
const outer = ref(66) // left and centre columns | OLED column (about 34 percent)
const inner = ref(26) // Tree and Palette (about 230 px at 1366) | Rack and Inspector
const left = ref(50)
const centre = ref(60)
</script>

<template>
  <div class="ns-shell">
    <ShellTopBar :project-name="projectName" />
    <main id="main" class="ns-main" tabindex="-1">
      <h1 class="ns-sr-only">Narsil, {{ projectName }}</h1>
      <CpSplitter v-model="outer" label="Resize the screen column" height="0px" :min="40" :max="80" second-label="Screen">
        <template #first>
          <CpSplitter v-model="inner" label="Resize the left column" height="0px" :min="15" :max="40">
            <template #first>
              <CpSplitter v-model="left" orientation="vertical" label="Resize Tree and Palette" height="100%" first-label="Tree" second-label="Palette">
                <template #first>
                  <PanePlaceholder
                    title="Tree"
                    empty="No pieces yet. The Tree lists every track and the pieces inside it."
                    hint="Pick a piece in the Palette to start."
                  />
                </template>
                <template #second>
                  <PanePlaceholder
                    title="Palette"
                    empty="Sounds, patterns and effects you can add will be listed here."
                    hint="Press one to hear it before you add it."
                  />
                </template>
              </CpSplitter>
            </template>
            <template #second>
              <CpSplitter v-model="centre" orientation="vertical" label="Resize Rack and Inspector" height="100%" first-label="Rack" second-label="Inspector">
                <template #first>
                  <PanePlaceholder
                    title="Rack"
                    empty="No tracks yet. Each track will get a strip here, with Mute, Solo and its main knobs."
                  />
                </template>
                <template #second>
                  <PanePlaceholder
                    title="Inspector"
                    empty="Nothing selected. Select a piece to see and change its settings."
                  />
                </template>
              </CpSplitter>
            </template>
          </CpSplitter>
        </template>
        <template #second>
          <ShellOledColumn :engine="engine" :project-name="projectName" :bpm="bpm" />
        </template>
      </CpSplitter>
    </main>
    <ShellPerformBar :engine="engine" :bpm="bpm" @update:bpm="bpm = $event" />
  </div>
</template>
