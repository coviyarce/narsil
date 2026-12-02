// Snippets (PLAN 4.6): every snippet builds through the tree commands, validates, and carries its tags and macros.
import { describe, expect, it } from 'vitest'
import { createProgram, tracksOf, validateProgram } from '../../src/core/tree/index.js'
import { manifest as M } from '../../src/core/manifest/index.js'
import { snippets, findSnippet, kick909, hats, clap, acidSaw, subBass, pad, riser } from '../../src/core/snippets/index.js'
import { pieceOn } from '../../src/core/snippets/helpers.js'

const trackNamed = (p, label) => tracksOf(p).find((t) => t.label === label)
const onSteps = (rhythm) => rhythm.steps.flatMap((on, i) => (on ? [i] : []))
const rhythmOf = (p, label) => trackNamed(p, label).chain.head.props.rhythm

describe('snippets build through the tree', () => {
  for (const s of snippets) {
    it(`${s.meta.name} validates and carries its meta`, () => {
      const { program, trackId } = s.build(M, createProgram())
      expect(validateProgram(program, M)).toEqual([])
      expect(program.meta.displayNames[trackId]).toBeTruthy()
      expect(program.meta.tags[trackId] ?? []).toEqual(s.meta.tags)
      expect(tracksOf(program)).toHaveLength(1)
      expect(tracksOf(program)[0].chain.links.at(-1).piece).toBe('mixer')
    })
  }

  it('the registry has a unique id per snippet, and findSnippet finds each', () => {
    const ids = snippets.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of snippets) expect(findSnippet(s.id)).toBe(s)
    expect(findSnippet('nope')).toBeUndefined()
  })
})

describe('snippet content', () => {
  it('909 kick: four on the floor on the 909 kit, tagged kick', () => {
    const { program, trackId } = kick909(M, createProgram())
    expect(onSteps(rhythmOf(program, 'kick'))).toEqual([0, 4, 8, 12])
    expect(rhythmOf(program, 'kick').token).toBe('bd')
    expect(trackNamed(program, 'kick').chain.head.props.kit.v).toBe('RolandTR909')
    expect(program.meta.tags[trackId]).toEqual(['kick'])
  })

  it('808 kick: same grid on the 808 kit, tagged kick', () => {
    const { program, trackId } = findSnippet('kick-808').build(M, createProgram())
    expect(onSteps(rhythmOf(program, 'kick'))).toEqual([0, 4, 8, 12])
    expect(trackNamed(program, 'kick').chain.head.props.kit.v).toBe('RolandTR808')
    expect(program.meta.tags[trackId]).toEqual(['kick'])
  })

  it('hats: offbeat eighths on hh', () => {
    const { program } = hats(M, createProgram())
    expect(onSteps(rhythmOf(program, 'hats'))).toEqual([2, 6, 10, 14])
    expect(rhythmOf(program, 'hats').token).toBe('hh')
  })

  it('clap: beats 2 and 4 on cp', () => {
    const { program } = clap(M, createProgram())
    expect(onSteps(rhythmOf(program, 'clap'))).toEqual([4, 12])
    expect(rhythmOf(program, 'clap').token).toBe('cp')
  })

  it('acid saw: riff with Subtract and Add, supersaw, resonant filter, echo and diode drive', () => {
    const { program, trackId } = acidSaw(M, createProgram())
    const notes = trackNamed(program, 'acidsaw').chain.head
    expect(notes.piece).toBe('notes')
    expect(notes.props.notes.t).toBe('chain')
    expect(notes.props.notes.chain.head.value).toEqual({ t: 'mini', src: '<0 4 0 9 7>*16' })
    expect(notes.props.notes.chain.links.map((l) => l.piece)).toEqual(['subtract', 'add'])
    expect(notes.props.key.v).toBe('g:minor')
    expect(pieceOn(program, M, trackId, 'add').props.amount.src).toBe('<7 [7 6] 5 [5 6]>')
    expect(pieceOn(program, M, trackId, 'synth').props.wave.v).toBe('supersaw')
    const f = pieceOn(program, M, trackId, 'filter').props
    expect([f.cutoff.v, f.resonance.v, f.envelope.t, f.envelope.v, f.envelope.max]).toEqual([100, 2, 'live', 7.4, 9])
    expect([f.filterDecay.v, f.filterSustain.v]).toEqual([0.12, 0.2])
    const e = pieceOn(program, M, trackId, 'echo').props
    expect([e.mix.t, e.mix.v, e.feedback.v]).toEqual(['live', 0.63, 0.6])
    const d = pieceOn(program, M, trackId, 'drive').props
    expect([d.level.v, d.type.v]).toEqual([0.7, 'diode'])
    expect(program.meta.displayNames[trackId]).toBe('Acid saw')
  })

  it('sub bass: Notes -14 with an Add, Resample 16, supersaw, live filter envelope 5', () => {
    const { program, trackId } = subBass(M, createProgram())
    const t = trackNamed(program, 'subbass')
    expect(t.chain.head.props.notes.chain.head.value).toEqual({ t: 'mini', src: '-14' })
    expect(t.chain.head.props.notes.chain.links.map((l) => l.piece)).toEqual(['add'])
    expect(pieceOn(program, M, trackId, 'resample').props.segments.v).toBe(16)
    expect(pieceOn(program, M, trackId, 'synth').props.wave.v).toBe('supersaw')
    expect(pieceOn(program, M, trackId, 'filter').props.envelope).toEqual({ t: 'live', v: 5, min: 0, max: 9 })
  })

  it('pad: a supersaw with a long amp envelope and space', () => {
    const { program, trackId } = pad(M, createProgram())
    const env = pieceOn(program, M, trackId, 'ampenv').props
    expect([env.attack.v, env.release.v]).toEqual([0.8, 1.5])
    expect(pieceOn(program, M, trackId, 'space').props.mix.v).toBe(0.4)
  })

  it('riser: white noise on all sixteen steps, a low filter with envelope, tagged riser, created muted', () => {
    const { program, trackId } = riser(M, createProgram())
    expect(tracksOf(program)[0].state).toBe('mute')
    expect(onSteps(rhythmOf(program, 'riser'))).toHaveLength(16)
    expect(rhythmOf(program, 'riser').token).toBe('white')
    expect(pieceOn(program, M, trackId, 'filter').props.cutoff.v).toBe(200)
    expect(pieceOn(program, M, trackId, 'filter').props.envelope.t).toBe('live')
    expect(program.meta.tags[trackId]).toEqual(['riser'])
  })
})

describe('inserting several snippets keeps labels and orbits unique', () => {
  it('two kicks become kick and kick2 on orbits 1 and 2', () => {
    let p = createProgram()
    p = kick909(M, p).program
    p = findSnippet('kick-808').build(M, p).program
    const tracks = tracksOf(p)
    expect(tracks.map((t) => t.label)).toEqual(['kick', 'kick2'])
    expect(tracks.map((t) => t.orbit)).toEqual([1, 2])
    expect(validateProgram(p, M)).toEqual([])
  })

  it('every snippet added to one project together validates, with unique labels and orbits', () => {
    let p = createProgram()
    for (const s of snippets) p = s.build(M, p).program
    expect(validateProgram(p, M)).toEqual([])
    const labels = tracksOf(p).map((t) => t.label)
    const orbits = tracksOf(p).map((t) => t.orbit)
    expect(new Set(labels).size).toBe(labels.length)
    expect(new Set(orbits).size).toBe(orbits.length)
  })
})
