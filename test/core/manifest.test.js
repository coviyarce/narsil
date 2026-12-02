import { describe, expect, it } from 'vitest'
import seed from '../../src/core/manifest/seed.json'
import example from '../../src/core/manifest/pieces/_example.js'
import { createManifest, manifest } from '../../src/core/manifest/index.js'
import { validatePiece, validateFiles } from '../../src/core/manifest/validate.js'

const good = () => structuredClone(example[0])

const filter = () => ({
  id: 'filter',
  form: 'group',
  kind: 'module',
  stage: 3,
  group: 'Shape the sound',
  label: 'Filter',
  icon: 'audio-lines',
  props: [
    { name: 'cutoff', label: 'Cutoff', method: 'lpf', type: 'number', min: 20, max: 20000, default: 20000, curve: 'log', unit: 'Hz', live: true, primary: true },
    { name: 'resonance', label: 'Resonance', method: 'lpq', type: 'number', min: 0, max: 50, default: 0 },
    { name: 'decay', label: 'Decay', method: 'lpdecay', type: 'number', min: 0, max: 4, default: 0.2, unit: 's' }
  ],
  placement: 'on-track',
  glossary: 'Removes the highs. Lower the cutoff to darken the sound.',
  example: 's("sawtooth").lpf(800)',
  phase: '0.1',
  lifecycle: 'narsil'
})

const paths = (problems) => problems.map((p) => p.path)

describe('validatePiece', () => {
  it('accepts a good function piece and a good module', () => {
    expect(validatePiece(good(), seed)).toEqual([])
    expect(validatePiece(filter(), seed)).toEqual([])
  })

  it('rejects an alias and suggests the documented name', () => {
    const p = filter()
    p.props[2].method = 'lpd'
    const out = validatePiece(p, seed)
    expect(out).toEqual([{ path: 'props[2].method', message: "'lpd' is an alias; use 'lpdecay'" }])
    const q = good()
    q.fn = 'seg'
    expect(validatePiece(q, seed)).toEqual([{ path: 'fn', message: "'seg' is an alias; use 'segment'" }])
  })

  it('rejects an unknown method', () => {
    const p = filter()
    p.props[1].method = 'nonsense'
    const out = validatePiece(p, seed)
    expect(paths(out)).toEqual(['props[1].method'])
    expect(out[0].message).toMatch(/not a documented Strudel name/)
  })

  it('rejects a bad range and a default outside it', () => {
    const p = good()
    p.props[0].min = 10
    p.props[0].max = 5
    expect(paths(validatePiece(p, seed))).toContain('props[0].max')
    const q = good()
    q.props[0].default = 99
    const out = validatePiece(q, seed)
    expect(out).toHaveLength(1)
    expect(out[0].path).toBe('props[0].default')
  })

  it('rejects live on a non-number', () => {
    const p = filter()
    p.props.push({ name: 'mode', label: 'Mode', method: 'lpf', type: 'enum', options: ['a'], live: true })
    expect(paths(validatePiece(p, seed))).toContain('props[3].live')
  })

  it('rejects missing docs when neither the piece nor the seed has a link', () => {
    const p = filter()
    p.props[0].method = 'all' // documented, but the seed has no docs link for it
    const out = validatePiece(p, seed)
    expect(paths(out)).toEqual(['props[0].docs'])
    p.props[0].docs = '/learn/effects/#lpf'
    expect(validatePiece(p, seed)).toEqual([])
  })

  it('rejects a duplicate id when given a shared set', () => {
    const ids = new Set()
    expect(validatePiece(good(), seed, { ids })).toEqual([])
    expect(validatePiece(good(), seed, { ids })).toEqual([{ path: 'id', message: "duplicate id 'example-faster'" }])
  })

  it('rejects kind, stage and placement that disagree', () => {
    const p = good()
    p.stage = 3
    expect(paths(validatePiece(p, seed))).toContain('stage')
    const q = good()
    q.placement = 'new-track'
    expect(paths(validatePiece(q, seed))).toContain('placement')
  })

  it('rejects an empty example, a missing field and an unknown field', () => {
    const p = good()
    p.example = '  '
    delete p.glossary
    p.extra = 1
    expect(paths(validatePiece(p, seed)).sort()).toEqual(['example', 'extra', 'glossary'])
  })
})

describe('validateFiles and createManifest', () => {
  it('prefixes paths with the file and catches duplicate ids across files', () => {
    const bad = filter()
    bad.props[2].method = 'lpd'
    const out = validateFiles(
      [
        { source: 'pieces/a.js', pieces: [good()] },
        { source: 'pieces/b.js', pieces: [good()] },
        { source: 'pieces/filter.js', pieces: [bad] }
      ],
      seed
    )
    expect(out).toEqual([
      { path: 'pieces/b.js > id', message: "duplicate id 'example-faster'" },
      { path: 'pieces/filter.js > props[2].method', message: "'lpd' is an alias; use 'lpdecay'" }
    ])
  })

  it('throws one clear error at load', () => {
    const bad = filter()
    bad.props[2].method = 'lpd'
    expect(() => createManifest([{ source: 'pieces/filter.js', pieces: [bad] }], seed)).toThrow(
      "pieces/filter.js > props[2].method: 'lpd' is an alias; use 'lpdecay'"
    )
  })

  it('builds the lookups; byMethod finds by documented name and by alias', () => {
    const m = createManifest([
      { source: 'pieces/_example.js', pieces: example },
      { source: 'pieces/filter.js', pieces: [filter()] }
    ], seed)
    expect(m.pieces).toHaveLength(2)
    expect(m.byId('filter').label).toBe('Filter')
    expect(m.byId('nope')).toBeUndefined()
    expect(m.byMethod('lpdecay').prop.name).toBe('decay')
    expect(m.byMethod('lpd').piece.id).toBe('filter')
    expect(m.byMethod('lpd').prop.method).toBe('lpdecay')
    expect(m.byMethod('cutoff').prop.name).toBe('cutoff')
    expect(m.byMethod('fast').piece.id).toBe('example-faster')
    expect(m.byMethod('fast').prop).toBeUndefined()
    expect(m.byMethod('unknown')).toBeUndefined()
    expect(m.byKind('module').map((p) => p.id)).toEqual(['filter'])
    expect(m.byStage(1).map((p) => p.id)).toEqual(['example-faster'])
  })

  it('fills docs from the seed', () => {
    const m = createManifest([{ source: 'pieces/filter.js', pieces: [filter()] }], seed)
    expect(m.byId('filter').props[0].docs).toBe('/learn/effects/#lpf')
    const f = createManifest(example.map((p) => ({ source: 'x', pieces: [p] })), seed)
    expect(f.byId('example-faster').docs).toBe('/learn/time-modifiers/#fast')
  })

  it('loads the real manifest from pieces/*.js without the test example', () => {
    expect(Array.isArray(manifest.pieces)).toBe(true)
    expect(manifest.byId('example-faster')).toBeUndefined()
  })
})
