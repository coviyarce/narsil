<script setup>
// The 0.1 desktop shell (PLAN 4.2): top bar, three columns in nested splitters, Perform bar. The regions hold the real
// components; the composition root (src/app/compose.js) hands over the store, engine, manifest and printer, so tests
// and the app use the same code.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CpSegmentedControl, CpSplitter } from '@coviyarce/covi-pi-1-design'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-vue-next'
import { findNode, walk } from '../core/tree/index.js'
import ShellTopBar from '../components/shell/ShellTopBar.vue'
import PanePlaceholder from '../components/shell/PanePlaceholder.vue'
import ShellOledColumn from '../components/shell/ShellOledColumn.vue'
import NsTree from '../components/tree/NsTree.vue'
import NsPalette from '../components/palette/NsPalette.vue'
import NsRack from '../components/rack/NsRack.vue'
import NsInspector from '../components/inspector/NsInspector.vue'
import NsPerform from '../components/perform/NsPerform.vue'
import NsEditor from '../components/editor/NsEditor.vue'
import { editorTrackFor } from '../components/editor/editable.js'
import { KEYMAP } from '../components/editor/rollModel.js'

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
// Rack (top) | the detail pane (bottom: Editor or Inspector). On a short screen (up to 900 px) the detail pane gets
// 60 percent: its knobs need the room. The Editor takes more when it opens (see openEditorRoom).
const centre = ref(vh <= 900 ? 40 : vh >= 1200 ? 50 : 38)
let centreUserSet = false
function onCentre(v) {
  centre.value = v
  centreUserSet = true
}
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

// ---------------------------------------------------------------- the detail pane: Editor or Inspector
//
// The bottom of the centre column shows one of two views, like Ableton's Clip and Device views: the Editor (the notes
// or steps of the selected track) and the Inspector (the knobs of the selected piece). Selecting a track, its Notes or
// Drum tile or its row in the Tree shows the Editor; selecting a module (Filter, Echo...) shows the Inspector.

const editorTrack = computed(() => editorTrackFor(program.value, store.state.selection.nodeId, manifest, findNode))
const detail = ref(/** @type {'editor' | 'inspector'} */ ('inspector'))
const showEditor = computed(() => detail.value === 'editor' && !!editorTrack.value)
const editor = ref(null)

/** Does selecting this node mean "edit its notes"? The track itself, or its Notes or Drum head. */
function wantsEditor(id) {
  const f = id ? findNode(program.value, id, manifest) : undefined
  if (!f || !editorTrackFor(program.value, id, manifest, findNode)) return false
  if (f.role === 'track' || f.role === 'chain') return true
  const piece = f.node.type === 'piece' ? manifest.byId(f.node.piece) : undefined
  return !!piece?.props.some((p) => p.type === 'notes' || p.type === 'rhythm')
}
watch(
  () => store.state.selection.nodeId,
  (id) => {
    if (!id) return
    detail.value = wantsEditor(id) ? 'editor' : 'inspector'
  }
)
const detailOptions = [
  { value: 'editor', label: 'Editor' },
  { value: 'inspector', label: 'Inspector' }
]

// When the Editor opens it gets the room: the detail pane grows (unless the splitter was moved by hand) and, on a
// screen narrower than 1600 px, the Tree and Palette fold away (unless they were toggled by hand).
const leftCollapsed = ref(false)
let leftUserSet = false
watch(showEditor, (on) => {
  if (!on) return
  if (!centreUserSet) centre.value = vh <= 900 ? 20 : 30
  if (!leftUserSet && vw < 1600) leftCollapsed.value = true
})
function toggleLeft() {
  leftUserSet = true
  leftCollapsed.value = !leftCollapsed.value
  say(leftCollapsed.value ? 'Tree and Palette hidden. Ctrl+B shows them.' : 'Tree and Palette shown.')
}

/** The Inspector's Notes property asks for the Editor ("Edit the notes in the Editor"). */
async function onEditorRequest() {
  detail.value = 'editor'
  await nextTick()
  editor.value?.focus()
}
onMounted(() => window.addEventListener('narsil:editor', onEditorRequest))
onBeforeUnmount(() => window.removeEventListener('narsil:editor', onEditorRequest))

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
  // Add needs the Palette: unfold the left column if the Editor folded it.
  if (leftCollapsed.value) {
    leftCollapsed.value = false
    await nextTick()
  }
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
/** Places where a letter key already means something: the Tree's type-ahead, menus, lists, sliders, dialogs. */
const ownsLetters = (t) => !!t?.closest?.('[role="tree"], [role="menu"], [role="listbox"], [role="combobox"], [role="slider"], [role="spinbutton"], [role="dialog"], [role="grid"], .cp-piano, .ns-editor')
const NOTE_KEYS = new Set([...KEYMAP, 'z', 'x'])
const isNoteKey = (e) => !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && NOTE_KEYS.has(e.key.toLowerCase())

/** Pass a note key on to the Editor and move the focus there. */
function toEditor(e) {
  if (!editor.value?.handleKey(e)) return false
  e.preventDefault()
  editor.value.focus()
  return true
}

// A Tree row clicked with the pointer selects its track and shows the Editor: a note key typed next goes to the
// Editor, not to the Tree's type-ahead. Once the Tree is used with other keys (arrows), letters are the Tree's again.
let treeByPointer = false
const onPointerDown = (e) => { treeByPointer = !!e.target?.closest?.('[role="tree"]') }
function onKeydownCapture(e) {
  if (!e.target?.closest?.('[role="tree"]')) return
  if (!isNoteKey(e)) {
    treeByPointer = false
    return
  }
  if (treeByPointer && showEditor.value && toEditor(e)) e.stopPropagation()
}
function onKeydown(e) {
  // Ctrl or Cmd+B: fold or unfold the Tree and Palette, from anywhere.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
    e.preventDefault()
    toggleLeft()
    return
  }
  // A note key while the Editor shows and the focus is on something that does not use letters (the track's tile,
  // a strip, the page): the piano roll takes it and the focus, so one click on a track and typing writes notes.
  // Only from where the user picks a track (the Rack, the detail pane, the page itself), never from Perform or the top bar.
  const fromTrackPick = e.target === document.body || !!e.target?.closest?.('.ns-rack, .ns-detail, main#main') && !e.target.closest('.ns-perform, .ns-oled')
  if (!e.defaultPrevented && showEditor.value && isNoteKey(e) && fromTrackPick && !inField(e.target) && !ownsLetters(e.target)) {
    toEditor(e)
    return
  }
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
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('keydown', onKeydownCapture, true)
  window.addEventListener('pointerdown', onPointerDown, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('keydown', onKeydownCapture, true)
  window.removeEventListener('pointerdown', onPointerDown, true)
})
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
          <div class="ns-work" :class="{ 'is-left-collapsed': leftCollapsed }">
            <div class="ns-rail">
              <button
                type="button"
                class="ns-rail__toggle"
                :aria-expanded="!leftCollapsed"
                aria-controls="ns-left-column"
                aria-keyshortcuts="Control+B Meta+B"
                :title="`${leftCollapsed ? 'Show' : 'Hide'} Tree and Palette (Ctrl+B)`"
                data-testid="toggle-left"
                @click="toggleLeft"
              >
                <component :is="leftCollapsed ? PanelLeftOpen : PanelLeftClose" :size="18" aria-hidden="true" />
                <span class="ns-sr-only">{{ leftCollapsed ? 'Show' : 'Hide' }} Tree and Palette</span>
              </button>
            </div>
            <CpSplitter v-model="inner" class="ns-work__split" label="Resize the left column" height="0px" :min="15" :max="40">
              <template #first>
                <div id="ns-left-column" class="ns-left">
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
                </div>
              </template>
              <template #second>
                <CpSplitter
                  :model-value="centre"
                  orientation="vertical"
                  :label="`Resize Rack and ${showEditor ? 'Editor' : 'Inspector'}`"
                  height="100%"
                  :min="15"
                  first-label="Rack pane"
                  :second-label="showEditor ? 'Editor pane' : 'Inspector pane'"
                  @update:model-value="onCentre"
                >
                  <template #first>
                    <NsRack :store="store" :engine="engine" @add="onAdd" />
                  </template>
                  <template #second>
                    <div class="ns-pane ns-detail" :class="{ 'is-editor': showEditor }">
                      <div class="ns-detail__head">
                        <h2 class="ns-pane__title">{{ showEditor ? 'Editor' : 'Inspector' }}<span v-if="showEditor" class="ns-detail__track"> · {{ program.meta?.displayNames?.[editorTrack.id] || editorTrack.label }}</span></h2>
                        <div id="ns-detail-tools" class="ns-detail__tools"></div>
                        <CpSegmentedControl
                          v-if="editorTrack"
                          class="ns-detail__switch"
                          :model-value="showEditor ? 'editor' : 'inspector'"
                          :options="detailOptions"
                          legend="Show"
                          hide-legend
                          size="sm"
                          data-testid="detail-switch"
                          @update:model-value="(v) => (detail = v)"
                        />
                      </div>
                      <NsEditor v-if="showEditor" ref="editor" :key="editorTrack.id" :store="store" :engine="engine" :manifest="manifest" :track-id="editorTrack.id" tools-to="#ns-detail-tools" />
                      <template v-else>
                        <NsInspector v-if="selectedPiece" :key="selectedPiece.id" :node="selectedPiece" :store="store" :manifest="manifest" />
                        <PanePlaceholder
                          v-else
                          title="Nothing selected"
                          empty="Select a track to edit its notes in the Editor, or a piece in the Rack or the Tree to see and change its settings."
                        />
                      </template>
                    </div>
                  </template>
                </CpSplitter>
              </template>
            </CpSplitter>
          </div>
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
