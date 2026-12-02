// The lucide icons the manifest names, imported one by one so the bundle only carries these.
import { Activity, ArrowLeftRight, AudioLines, Code, Drum, FastForward, Flame, Keyboard, Layers, Minus, Music, Plus, Repeat, Repeat2, Rewind, Scissors, SlidersVertical, Waves } from 'lucide-vue-next'

const icons = {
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

export const iconFor = (/** @type {string | undefined} */ name) => (name ? icons[name] : undefined) ?? Code
export const plusIcon = Plus
