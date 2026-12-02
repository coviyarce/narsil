// Templates (PLAN 3.6, 4.5, 4.6): trance() reproduces the video's structure; empty() is Tempo and Master only.
import { describe, expect, it } from 'vitest'
import { tracksOf, validateProgram } from '../../src/core/tree/index.js'
import { manifest as M } from '../../src/core/manifest/index.js'
import { empty, templates, trance } from '../../src/core/snippets/index.js'
import { masterOf, pieceOn } from '../../src/core/snippets/helpers.js'

const labelled = (p, label) => tracksOf(p).find((t) => t.label === label)

describe('trance()', () => {
  const p = trance(M)
  const acid = labelled(p, 'acid')
  const kick = labelled(p, 'kick')

  it('validates, with unique labels and unique orbits', () => {
    expect(validateProgram(p, M)).toEqual([])
    const labels = tracksOf(p).map((t) => t.label)
    const orbits = tracksOf(p).map((t) => t.orbit)
    expect(new Set(labels).size).toBe(labels.length)
    expect(new Set(orbits).size).toBe(orbits.length)
  })

  it('is named, at 140 BPM, with the tracks in the video order: acid, kick, bass, hats, riser', () => {
    expect(p.meta.name).toBe('Trance sketch')
    expect(p.children[0]).toMatchObject({ type: 'tempo', bpm: 140 })
    expect(tracksOf(p).map((t) => t.label)).toEqual(['acid', 'kick', 'bass', 'hats', 'riser'])
    expect(tracksOf(p).map((t) => t.orbit)).toEqual([1, 2, 3, 4, 5])
  })

  it('has the riser muted and the others on', () => {
    expect(labelled(p, 'riser').state).toBe('mute')
    expect(['acid', 'kick', 'bass', 'hats'].map((l) => labelled(p, l).state)).toEqual(['on', 'on', 'on', 'on'])
  })

  it('tags the kick and the riser, and nothing else', () => {
    expect(p.meta.tags[kick.id]).toEqual(['kick'])
    expect(p.meta.tags[labelled(p, 'riser').id]).toEqual(['riser'])
    expect(p.meta.tags[acid.id]).toBeUndefined()
    expect(p.meta.tags[labelled(p, 'bass').id]).toBeUndefined()
  })

  it('kick Mixer ducks the acid track', () => {
    const mixer = pieceOn(p, M, kick.id, 'mixer')
    expect(mixer.props.duckTarget).toEqual({ t: 'track', ref: acid.id })
    expect(mixer.props.duckDepth.v).toBe(0.8)
  })

  it('pins the acid Filter envelope, the acid Echo mix and the Master DJ filter', () => {
    const filter = pieceOn(p, M, acid.id, 'filter')
    const echo = pieceOn(p, M, acid.id, 'echo')
    const master = masterOf(p)
    expect(p.meta.pinned).toEqual([
      { nodeId: filter.id, prop: 'envelope' },
      { nodeId: echo.id, prop: 'mix' },
      { nodeId: master.id, prop: 'djf' }
    ])
  })

  it('Master is last, carries a live DJ filter at 0.5, and the Voice has echo .3 and space .4', () => {
    expect(p.children.at(-1)).toMatchObject({ type: 'master', props: { djf: { t: 'live', v: 0.5, min: 0, max: 1 } } })
    expect(p.voice.props).toMatchObject({ echo: { t: 'num', v: 0.3 }, space: { t: 'num', v: 0.4 } })
  })

  it('the acid chain matches PLAN 3.6: Notes with Subtract and Add, then supersaw, filter, echo, drive, mixer', () => {
    expect(acid.chain.head.props.notes.chain.links.map((l) => l.piece)).toEqual(['subtract', 'add'])
    expect(acid.chain.links.map((l) => l.piece)).toEqual(['synth', 'filter', 'echo', 'drive', 'mixer'])
  })

  it('the bass is the sub bass: Add, Resample 16, supersaw, Filter, Mixer', () => {
    const bass = labelled(p, 'bass')
    expect(bass.chain.head.props.notes.chain.links.map((l) => l.piece)).toEqual(['add'])
    expect(bass.chain.links.map((l) => l.piece)).toEqual(['resample', 'synth', 'filter', 'mixer'])
  })

  it('the riser is a white-noise drum with its own filter', () => {
    const riser = labelled(p, 'riser')
    expect(riser.chain.head.props.rhythm.token).toBe('white')
    expect(riser.chain.links.map((l) => l.piece)).toEqual(['filter', 'mixer'])
  })

  it.todo('prints without throwing: needs src/core/print on main (PLAN 3.3); add the assertion when it lands')
})

describe('empty()', () => {
  const p = empty(M)

  it('is Tempo 120 and a Master, and nothing else', () => {
    expect(validateProgram(p, M)).toEqual([])
    expect(p.children.map((s) => s.type)).toEqual(['tempo', 'master'])
    expect(p.children[0].bpm).toBe(120)
    expect(tracksOf(p)).toHaveLength(0)
    expect(p.meta.name).toBe('Untitled')
  })

  it('has the Master DJ filter at 0.5', () => {
    expect(masterOf(p).props.djf).toEqual({ t: 'live', v: 0.5, min: 0, max: 1 })
  })
})

describe('templates list', () => {
  it('lists both templates, each building a program that validates', () => {
    expect(templates.map((t) => t.id)).toEqual(['trance', 'empty'])
    for (const t of templates) expect(validateProgram(t.build(M), M)).toEqual([])
  })
})
