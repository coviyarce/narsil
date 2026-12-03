<script setup>
// The 0.1 desktop shell (PLAN 4.2): top bar, three columns in nested splitters, Perform bar. The regions hold the real
// components; the composition root (src/app/compose.js) hands over the store, engine, manifest and printer, so tests
// and the app use the same code.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { CpSplitter } from '@coviyarce/covi-pi-1-design'
import { findNode, walk } from '../core/tree/index.js'
import ShellTopBar from '../components/shell/ShellTopBar.vue'
import PanePlaceholder from '../components/shell/PanePlaceholder.vue'
import ShellOledColumn from '../components/shell/ShellOledColumn.vue'
import NsTree from '../components/tree/NsTree.vue'
import NsPalette from '../components/palette/NsPalette.vue'
import NsRack from '../components/rack/NsRack.vue'
import NsInspector from '../components/inspector/NsInspector.vue'
import NsPerform from '../components/perform/NsPerform.vue'

const props = defineProps({
  /** { store, engine, manifest, print } from composeApp(). */
  app: { type: Object, required: true }
})
const { store, engine, manifest, print } = props.app

// Starting sizes by screen. Up to 1919 px wide: the 0.1 split (Tree and Palette about 230 px at 1366). From 1920 px
// (a 2K or larger screen) the left column and the OLED column take a larger share, so the panes use the space.
const vw = typeof innerWidth === 'number' ? innerWidth : 1366
const vh = typeof innerHeight === 'number' ? innerHeight : 900
const wide = vw >= 1920
const outer = ref(66) // left and centre columns | OLED column (34 percent: about 650 px at 1920, 870 at 2560)
const inner = ref(wide ? 27 : 26) // Tree and Palette | Rack and Inspector
const left = ref(50)
// Rack (top) | Inspector (bottom). On a short screen (up to 900 px) the Inspector gets 60 percent: its knobs need the room.
const centre = ref(vh <= 900 ? 40 : vh >= 1200 ? 50 : 38)
const recording = ref(false)

const program = computed(() => store.program.value)
const projectName = computed(() => program.value.meta?.name || 'Untitled')

// The code on screen. A program the printer cannot print keeps the last good text instead of blanking the screen.
let lastPrinted = { code: '', spans: [] }
const printed = computed(() => {
  try {
    lastPrinted = print(program.value, 'display')
  } catch (e) {
    console.warn('[narsil] the printer failed', e)
  }
  return lastPrinted
})

/** "G min" from the first Notes piece's key ("g:minor"). */
const keyLabel = computed(() => {
  for (const f of walk(program.value, manifest)) {
    if (f.node.type !== 'piece' || f.node.piece !== 'notes') continue
    const def = manifest.byId('notes')?.props.find((p) => p.name === 'key')
    const raw = String(f.node.props?.key?.v ?? def?.default ?? '')
    if (!raw) return ''
    const [root, mode = ''] = raw.split(':')
    const short = { minor: 'min', major: 'maj' }[mode] ?? mode
    return [root.replace(/\d+$/, '').replace(/^./, (c) => c.toUpperCase()), short].filter(Boolean).join(' ')
  }
  return ''
})

/** The Inspector shows the selected piece; a track, the Master or nothing selected shows the empty state. */
const selectedPiece = computed(() => {
  const id = store.state.selection.nodeId
  const found = id ? findNode(program.value, id, manifest) : undefined
  return found && found.node.type === 'piece' ? found.node : null
})

// ---------------------------------------------------------------- Add: the Palette, aimed at the track

const palette = ref(null)
/** Tree and Rack ask for an Add: select where it should go, then put the focus in the Palette's filter. */
async function onAdd(event) {
  const id = event?.rowId ?? event?.trackId ?? null
  store.select(id && findNode(program.value, id, manifest) ? id : null)
  await nextTick()
  palette.value?.focusFilter()
}

/** The command palette's "Add <piece>": the Palette's filter finds it. */
async function onPalette(pieceId) {
  await onAdd({ rowId: store.state.selection.nodeId })
  await palette.value?.focusFilter(manifest.byId(pieceId)?.label ?? '')
}

// ---------------------------------------------------------------- global undo and redo

const announce = ref('')
let flip = false
function say(text) {
  flip = !flip
  announce.value = text + (flip ? '' : '​')
}
const inField = (t) => !!t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')
function onKeydown(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || inField(e.target)) return
  const k = e.key.toLowerCase()
  if (k === 'z' && !e.shiftKey) {
    e.preventDefault()
    say(store.undo().refused ?? 'Undid the last change.')
  } else if ((k === 'z' && e.shiftKey) || k === 'y') {
    e.preventDefault()
    say(store.redo().refused ?? 'Redid the change.')
  }
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="ns-shell">
    <ShellTopBar
      :store="store"
      :engine="engine"
      :manifest="manifest"
      :storage="app.storage ?? undefined"
      :storage-key="app.storageKey"
      @palette="onPalette"
      @say="say"
    />
    <main id="main" class="ns-main" tabindex="-1">
      <h1 class="ns-sr-only">Narsil, {{ projectName }}</h1>
      <CpSplitter v-model="outer" label="Resize the screen column" height="0px" :min="40" :max="80" second-label="Screen">
        <template #first>
          <CpSplitter v-model="inner" label="Resize the left column" height="0px" :min="15" :max="40">
            <template #first>
              <CpSplitter v-model="left" orientation="vertical" label="Resize Tree and Palette" height="100%" first-label="Tree pane" second-label="Palette pane">
                <template #first>
                  <div class="ns-pane">
                    <h2 class="ns-pane__title">Tree</h2>
                    <NsTree :store="store" :manifest="manifest" @add="onAdd" />
                  </div>
                </template>
                <template #second>
                  <div class="ns-pane">
                    <h2 class="ns-pane__title">Palette</h2>
                    <NsPalette ref="palette" :store="store" :manifest="manifest" :engine="engine" />
                  </div>
                </template>
              </CpSplitter>
            </template>
            <template #second>
              <CpSplitter v-model="centre" orientation="vertical" label="Resize Rack and Inspector" height="100%" first-label="Rack pane" second-label="Inspector pane">
                <template #first>
                  <NsRack :store="store" :engine="engine" @add="onAdd" />
                </template>
                <template #second>
                  <div class="ns-pane">
                    <h2 class="ns-pane__title">Inspector</h2>
                    <NsInspector v-if="selectedPiece" :key="selectedPiece.id" :node="selectedPiece" :store="store" :manifest="manifest" />
                    <PanePlaceholder
                      v-else
                      title="Nothing selected"
                      empty="Select a piece in the Rack or the Tree to see and change its settings."
                    />
                  </div>
                </template>
              </CpSplitter>
            </template>
          </CpSplitter>
        </template>
        <template #second>
          <ShellOledColumn :store="store" :engine="engine" :printed="printed" :key-label="keyLabel" :recording="recording" />
        </template>
      </CpSplitter>
    </main>
    <NsPerform v-model:recording="recording" :store="store" :engine="engine" :manifest="manifest" />
    <p class="ns-sr-only" role="status" aria-live="polite">{{ announce }}</p>
  </div>
</template>
