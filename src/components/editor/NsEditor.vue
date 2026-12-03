<script setup>
// The Editor (docs/NOTES-UX.md): the notes and rhythms of one track, in the large pane at the bottom of the centre
// column. A melody track (its head is a Notes piece) gets the piano roll; a drum track gets its step rows (the rhythm
// editor, with the sibling rows of a Layer). The Inspector keeps the module knobs.
import { computed, ref } from 'vue'
import manifestDefault from '../../core/manifest/index.js'
import { tracksOf } from '../../core/tree/index.js'
import NsPropRhythm from '../props/NsPropRhythm.vue'
import NsPianoRoll from './NsPianoRoll.vue'
import { editableOf } from './editable.js'

const props = defineProps({
  store: { type: Object, required: true },
  engine: { type: Object, default: undefined },
  manifest: { type: Object, default: undefined },
  /** The track to edit. */
  trackId: { type: String, required: true },
  /** Where the piano roll puts its key and bar controls (the shell's detail header). */
  toolsTo: { type: String, default: '' }
})

const mf = computed(() => props.manifest ?? props.store.manifest ?? manifestDefault)
const program = computed(() => props.store.program.value)
const track = computed(() => tracksOf(program.value).find((t) => t.id === props.trackId))
const name = computed(() => program.value.meta?.displayNames?.[props.trackId] || track.value?.label || 'Track')
const what = computed(() => (track.value ? editableOf(track.value, mf.value) : null))
const rhythmProp = computed(() => (what.value?.kind === 'drum' ? mf.value.byId(what.value.node.piece)?.props.find((p) => p.type === 'rhythm') : null))

const roll = ref(null)
defineExpose({
  /** Pass a key on to the piano roll (the shell does this for note keys pressed outside the Editor). */
  handleKey: (e) => roll.value?.handleKey(e) ?? false,
  focus: () => roll.value?.focus()
})
</script>

<template>
  <section class="ns-editor" :aria-label="`Editor, ${name}`" data-testid="editor" :data-track="trackId">
    <NsPianoRoll v-if="what?.kind === 'notes'" ref="roll" :key="what.node.id" :node="what.node" :store="store" :engine="engine" :track-name="name" :tools-to="toolsTo" />
    <div v-else-if="what?.kind === 'drum' && rhythmProp" class="ns-editor__drum" data-testid="editor-drum">
      <NsPropRhythm :key="what.node.id" :prop="rhythmProp" :node-id="what.node.id" :value="what.node.props?.[rhythmProp.name]" :store="store" :engine="engine" />
    </div>
    <p v-else class="ns-editor__none">This track has no notes or steps to edit. Its pieces are in the Inspector.</p>
  </section>
</template>

<style scoped>
.ns-editor { display: grid; min-height: 0; height: 100%; }
.ns-editor__drum { align-self: start; max-width: 64rem; }
.ns-editor__none { margin: 0; color: var(--cp-ink); }
</style>
