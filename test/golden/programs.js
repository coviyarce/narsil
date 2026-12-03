// The programs behind the golden files (test/golden/<name>.strudel), all built with the tree commands, the way the
// app builds them. Not a test file (no .test. in the name); the browser self-test reads the .strudel files.
import manifest from '../../src/core/manifest/index.js'
import { addLayer, addPiece, createProgram, setProp, setTrackState, tracksOf, wrap } from '../../src/core/tree/index.js'

export { manifest }

/** Apply a command or throw with its plain-language refusal. */
export function run(program, command, req) {
  const r = command(program, manifest, req)
  if (r.refused) throw new Error(`${command.name} refused: ${r.refused}`)
  return r.program
}

export const num = (v) => ({ t: 'num', v })
export const live = (v, min, max) => ({ t: 'live', v, min, max })
export const name = (v) => ({ t: 'name', v })
export const mini = (src) => ({ t: 'mini', src })

/** A rhythm value: `on` lists the steps (0 to 16 * bars - 1) that play. */
export const rhythm = (token, on, bars = 1) => ({
  t: 'rhythm',
  bars,
  token,
  steps: Array.from({ length: bars * 16 }, (_, i) => on.includes(i))
})

/** A small builder over a program: add tracks, set properties by piece id, look nodes up. */
export class Build {
  constructor(program = createProgram()) {
    this.p = program
  }

  /** Add a track from a stage 0 piece; returns the track node. */
  track(pieceId, displayName) {
    this.p = run(this.p, addPiece, { pieceId, displayName })
    return tracksOf(this.p).at(-1)
  }

  /** The current track node by label. */
  get(label) {
    return tracksOf(this.p).find((t) => t.label === label)
  }

  /** Add a piece to a track (a module, a transform or the Synth). */
  add(label, pieceId) {
    this.p = run(this.p, addPiece, { pieceId, trackId: this.get(label).id })
    return this
  }

  /** The piece node of a track (head or link) by manifest piece id. */
  piece(label, pieceId) {
    const t = this.get(label)
    return [t.chain.head, ...t.chain.links].find((n) => n.type === 'piece' && n.piece === pieceId)
  }

  /** Set a property of a track's piece. */
  set(label, pieceId, prop, value) {
    const r = setProp(this.p, manifest, { nodeId: this.piece(label, pieceId).id, prop, value })
    if (r.refused && r.refused !== 'Nothing changed.') throw new Error(`setProp refused: ${r.refused}`)
    if (!r.refused) this.p = r.program // 'Nothing changed' when the value is already the default
    return this
  }

  state(label, state) {
    this.p = run(this.p, setTrackState, { trackId: this.get(label).id, state })
    return this
  }

  tempo(bpm) {
    const r = setProp(this.p, manifest, { nodeId: this.p.children.find((s) => s.type === 'tempo').id, prop: 'bpm', value: num(bpm) })
    if (!r.refused) this.p = r.program // refused when the tempo is already that
    return this
  }

  /** The djf of a Master, appended after the tracks (Master has no palette entry in 0.1). */
  master(value) {
    const id = `n${this.p.meta.nextId}`
    this.p = {
      ...this.p,
      children: [...this.p.children, { type: 'master', id, props: { djf: value } }],
      meta: { ...this.p.meta, nextId: this.p.meta.nextId + 1 }
    }
    return this
  }

  voice(mode, props = {}) {
    this.p = run(this.p, setProp, { nodeId: this.p.voice.id, prop: 'mode', value: name(mode) })
    for (const [k, v] of Object.entries(props)) this.p = run(this.p, setProp, { nodeId: this.p.voice.id, prop: k, value: num(v) })
    return this
  }

  /** Notes with a nested pattern chain: head "src", then Subtract / Add links inside the pattern. */
  pattern(label, src, links = []) {
    const host = this.piece(label, 'notes')
    this.p = run(this.p, setProp, { nodeId: host.id, prop: 'notes', value: mini(src) })
    for (const [pieceId, amount] of links) {
      this.p = run(this.p, addPiece, { pieceId, patternOf: { nodeId: host.id, prop: 'notes' } })
      const chain = this.piece(label, 'notes').props.notes.chain
      const link = chain.links.filter((l) => l.piece === pieceId).at(-1)
      const r = setProp(this.p, manifest, { nodeId: link.id, prop: 'amount', value: mini(amount) })
      if (!r.refused) this.p = r.program // refused 'Nothing changed' when the amount is the default
    }
    return this
  }
}

// ---------------------------------------------------------------- the trance template (PLAN 3.6)

function trance() {
  const b = new Build().tempo(140)

  b.track('notes', 'acid')
  b.pattern('acid', '<0 4 0 9 7>*16', [['subtract', '7'], ['add', '<7 [7 6] 5 [5 6]>']])
  b.add('acid', 'synth').set('acid', 'synth', 'wave', name('supersaw'))
  b.add('acid', 'filter')
    .set('acid', 'filter', 'cutoff', num(100))
    .set('acid', 'filter', 'resonance', num(2))
    .set('acid', 'filter', 'envelope', live(7.4, 0, 9))
    .set('acid', 'filter', 'filterDecay', num(0.12))
    .set('acid', 'filter', 'filterSustain', num(0.2))
  b.add('acid', 'echo').set('acid', 'echo', 'mix', live(0.63, 0, 1)).set('acid', 'echo', 'feedback', num(0.6))
  b.add('acid', 'drive').set('acid', 'drive', 'level', num(0.7)).set('acid', 'drive', 'type', name('diode'))

  b.track('drum', 'kick')
  b.set('kick', 'drum', 'rhythm', rhythm('bd', [0, 4, 8, 12])).set('kick', 'drum', 'kit', name('RolandTR909'))
  b.set('kick', 'mixer', 'duckTarget', { t: 'track', ref: b.get('acid').id }).set('kick', 'mixer', 'duckDepth', num(0.8))

  b.track('notes', 'bass')
  b.pattern('bass', '-14', [['add', '<7 [7 6] 5 [<5 -2> 6]>']])
  b.add('bass', 'resample')
  b.add('bass', 'synth').set('bass', 'synth', 'wave', name('supersaw'))
  b.add('bass', 'filter')
    .set('bass', 'filter', 'cutoff', num(100))
    .set('bass', 'filter', 'resonance', num(2))
    .set('bass', 'filter', 'envelope', live(5, 0, 9))
    .set('bass', 'filter', 'filterDecay', num(0.12))
    .set('bass', 'filter', 'filterSustain', num(0.2))

  b.track('drum', 'hats')
  b.set('hats', 'drum', 'rhythm', rhythm('hh', [2, 6, 10, 14])).set('hats', 'drum', 'kit', name('RolandTR909'))

  b.track('drum', 'riser')
  b.set('riser', 'drum', 'rhythm', { t: 'raw', src: '"white*16"' }).state('riser', 'mute')

  b.master(live(0.5, 0, 1))
  b.voice('wet', { echo: 0.3, space: 0.4 })
  return b.p
}

// ---------------------------------------------------------------- the others

function empty() {
  return createProgram()
}

function muteSolo() {
  const b = new Build().tempo(128)
  b.track('drum', 'kick')
  b.set('kick', 'drum', 'rhythm', rhythm('bd', [0, 4, 8, 12]))
  b.track('drum', 'snare')
  b.set('snare', 'drum', 'rhythm', rhythm('sd', [4, 12]))
  b.track('notes', 'lead')
  b.state('kick', 'mute').state('snare', 'solo')
  return b.p
}

function layerStack() {
  const b = new Build().tempo(132)
  b.track('drum', 'Full Kit')
  b.set('fullkit', 'drum', 'rhythm', rhythm('bd', [0, 4, 8, 12])).set('fullkit', 'drum', 'kit', name('RolandTR909'))
  b.p = run(b.p, wrap, { trackId: b.get('fullkit').id })
  b.p = run(b.p, addLayer, { containerId: b.get('fullkit').chain.head.id, pieceId: 'notes' })
  const layers = b.get('fullkit').chain.head.props.children.chains
  b.p = run(b.p, setProp, { nodeId: layers[1].head.id, prop: 'key', value: name('d:dorian') })
  b.add('fullkit', 'filter').set('fullkit', 'filter', 'cutoff', num(1200))
  return b.p
}

const rhythmTrack = (label, token, on, bars = 1) => {
  const b = new Build().tempo(124)
  b.track('drum', label)
  b.set(label, 'drum', 'rhythm', rhythm(token, on, bars))
  return b.p
}

function rhythmFourOnFloor() {
  return rhythmTrack('kick', 'bd', [0, 4, 8, 12])
}

function rhythmOffbeat() {
  return rhythmTrack('hats', 'hh', [2, 6, 10, 14])
}

function rhythmSixteen() {
  return rhythmTrack('snare', 'sd', [0, 3, 6, 7, 10, 13])
}

function rhythmTwoBars() {
  // Bar one is four on the floor; bar two has a sixteenth in it and needs all 16 slots; a third bar is empty.
  const b = new Build().tempo(124)
  b.track('drum', 'kick')
  b.set('kick', 'drum', 'rhythm', rhythm('bd', [0, 4, 8, 12, 16, 20, 25, 28], 3))
  return b.p
}

function liveSliders() {
  const b = new Build().tempo(120)
  b.track('notes', 'lead')
  b.add('lead', 'faster').set('lead', 'faster', 'factor', live(2, 0.25, 16))
  b.add('lead', 'filter').set('lead', 'filter', 'cutoff', live(800, 20, 20000)).set('lead', 'filter', 'envelope', live(3.5, -9, 9))
  b.add('lead', 'echo').set('lead', 'echo', 'mix', live(0.25, 0, 1))
  b.add('lead', 'space').set('lead', 'space', 'mix', live(0.3, 0, 1))
  b.add('lead', 'drive').set('lead', 'drive', 'amount', live(1, 0, 10))
  b.set('lead', 'mixer', 'level', live(0.9, 0, 2))
  b.master(live(0.5, 0, 1))
  return b.p
}

function duck() {
  const b = new Build().tempo(126)
  b.track('drum', 'kick')
  b.set('kick', 'drum', 'rhythm', rhythm('bd', [0, 4, 8, 12]))
  b.track('notes', 'pad')
  b.track('notes', 'bass')
  // The pad ducks to the kick (orbit 1).
  b.set('pad', 'mixer', 'duckTarget', { t: 'track', ref: b.get('kick').id }).set('pad', 'mixer', 'duckDepth', num(0.6)).set('pad', 'mixer', 'duckAttack', num(0.2))
  b.set('bass', 'mixer', 'duckTarget', { t: 'track', ref: b.get('kick').id })
  // A dangling reference (it should not happen, the tree clears it) prints nothing rather than a wrong orbit.
  b.p = { ...b.p, children: b.p.children.map((s) => (s.label === 'bass' ? withDangling(s) : s)) }
  return b.p
}

function withDangling(track) {
  const links = track.chain.links.map((l) => (l.piece === 'mixer' ? { ...l, props: { ...l.props, duckTarget: { t: 'track', ref: 'n9999' } } } : l))
  return { ...track, chain: { ...track.chain, links } }
}

/** Every golden: name -> { build(), mode? }. The file is test/golden/<name>.strudel. */
/** Notes as written by the piano roll: degrees in key print n().scale(); note names print note() and no key. */
function notesNames() {
  const b = new Build().tempo(140)
  b.track('notes', 'lead')
  b.set('lead', 'notes', 'notes', mini('0 2 4 ~ 6 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~')).set('lead', 'notes', 'key', name('g:minor'))
  b.add('lead', 'synth')
  b.track('notes', 'arp')
  b.set('arp', 'notes', 'notes', mini('<[g3 bb3 e3 ~] [c4 db4 ~ ~]>')).set('arp', 'notes', 'key', name('g:minor'))
  return b.p
}

export const goldens = {
  'trance': { build: trance, mode: 'display' },
  'trance-export': { build: trance, mode: 'export' },
  'empty': { build: empty },
  'mute-solo': { build: muteSolo },
  'layer-stack': { build: layerStack },
  'rhythm-four-on-floor': { build: rhythmFourOnFloor },
  'rhythm-offbeat-hats': { build: rhythmOffbeat },
  'rhythm-sixteen-irregular': { build: rhythmSixteen },
  'rhythm-three-bars': { build: rhythmTwoBars },
  'live-sliders': { build: liveSliders },
  'duck': { build: duck },
  'notes-names': { build: notesNames }
}
