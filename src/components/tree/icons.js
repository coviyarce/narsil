// Row icons for the tree: the manifest names a lucide icon per piece ('audio-lines'); the component needs the
// component itself. Named imports keep the bundle small. A test makes sure every piece in the manifest has one.
import {
  Activity, ArrowLeftRight, AudioLines, Box, Code, Drum, FastForward, Flame, FolderTree, Gauge, Keyboard,
  Layers, Mic, Minus, Music, Plus, Repeat, Repeat2, Rewind, Scissors, SlidersHorizontal, SlidersVertical, Waves
} from 'lucide-vue-next'

/** Piece icons by the lucide name the manifest uses. */
export const PIECE_ICONS = {
  activity: Activity,
  'arrow-left-right': ArrowLeftRight,
  'audio-lines': AudioLines,
  drum: Drum,
  'fast-forward': FastForward,
  flame: Flame,
  keyboard: Keyboard,
  layers: Layers,
  minus: Minus,
  music: Music,
  plus: Plus,
  repeat: Repeat,
  'repeat-2': Repeat2,
  rewind: Rewind,
  scissors: Scissors,
  'sliders-vertical': SlidersVertical,
  waves: Waves
}

/** Icons for the rows that are not pieces. */
export const ROW_ICONS = { program: FolderTree, tempo: Gauge, voice: Mic, master: SlidersHorizontal, layer: Layers, raw: Code, track: Music }

/** The icon of a piece by the manifest's lucide name; a plain box when the name is not known yet. */
export const iconFor = (/** @type {string | undefined} */ name) => (name && PIECE_ICONS[name]) || Box
