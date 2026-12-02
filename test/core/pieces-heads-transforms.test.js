import { describe, expect, it } from 'vitest'
import seed from '../../src/core/manifest/seed.json'
import drum from '../../src/core/manifest/pieces/drum.js'
import notes from '../../src/core/manifest/pieces/notes.js'
import synth from '../../src/core/manifest/pieces/synth.js'
import faster from '../../src/core/manifest/pieces/faster.js'
import slower from '../../src/core/manifest/pieces/slower.js'
import reverse from '../../src/core/manifest/pieces/reverse.js'
import repeatEach from '../../src/core/manifest/pieces/repeateach.js'
import resample from '../../src/core/manifest/pieces/resample.js'
import add from '../../src/core/manifest/pieces/add.js'
import subtract from '../../src/core/manifest/pieces/subtract.js'
import layer from '../../src/core/manifest/pieces/layer.js'
import { resolveName, validatePiece } from '../../src/core/manifest/validate.js'
import { byMethod, byId, pieces as allPieces } from '../../src/core/manifest/index.js'

const files = [
  { file: 'drum.js', pieces: drum, id: 'drum', form: 'group', kind: 'instrument', stage: 0, placement: 'new-track', head: true },
  { file: 'notes.js', pieces: notes, id: 'notes', form: 'group', kind: 'instrument', stage: 0, placement: 'new-track', head: true },
  { file: 'synth.js', pieces: synth, id: 'synth', form: 'group', kind: 'instrument', stage: 2, placement: 'on-track' },
  { file: 'faster.js', pieces: faster, id: 'faster', form: 'method', fn: 'fast', kind: 'transform', stage: 1, placement: 'on-track' },
  { file: 'slower.js', pieces: slower, id: 'slower', form: 'method', fn: 'slow', kind: 'transform', stage: 1, placement: 'on-track' },
  { file: 'reverse.js', pieces: reverse, id: 'reverse', form: 'method', fn: 'rev', kind: 'transform', stage: 1, placement: 'on-track' },
  { file: 'repeateach.js', pieces: repeatEach, id: 'repeat-each', form: 'method', fn: 'ply', kind: 'transform', stage: 1, placement: 'on-track' },
  { file: 'resample.js', pieces: resample, id: 'resample', form: 'method', fn: 'segment', kind: 'transform', stage: 1, placement: 'on-track' },
  { file: 'add.js', pieces: add, id: 'add', form: 'method', fn: 'add', kind: 'transform', stage: 1, placement: 'in-pattern' },
  { file: 'subtract.js', pieces: subtract, id: 'subtract', form: 'method', fn: 'sub', kind: 'transform', stage: 1, placement: 'in-pattern' },
  { file: 'layer.js', pieces: layer, id: 'layer', form: 'call', fn: 'stack', kind: 'container', stage: 0, placement: 'on-track' }
]

// Every name a piece example calls: `.name(` chains and top-level calls.
const calledNames = (code) => {
  const names = new Set()
  for (const m of code.matchAll(/\.([A-Za-z][A-Za-z0-9]*)\s*\(/g)) names.add(m[1])
  for (const m of code.matchAll(/(?:^|[^.\w])([A-Za-z][A-Za-z0-9]*)\s*\(/g)) names.add(m[1])
  return [...names]
}

describe('0.1 head and transform pieces', () => {
  it.each(files)('$file loads as one piece with the catalogue fields', ({ pieces, id, form, kind, stage, placement }) => {
    expect(Array.isArray(pieces)).toBe(true)
    expect(pieces).toHaveLength(1)
    const [piece] = pieces
    expect(piece.id).toBe(id)
    expect(piece.form).toBe(form)
    expect(piece.kind).toBe(kind)
    expect(piece.stage).toBe(stage)
    expect(piece.placement).toBe(placement)
    expect(piece.phase).toBe('0.1')
    expect(piece.lifecycle).toBe('narsil')
    expect(piece.icon).toMatch(/^[a-z0-9-]+$/)
    expect(piece.glossary.length).toBeGreaterThan(0)
    expect(piece.label.length).toBeGreaterThan(0)
  })

  it.each(files)('$file passes validatePiece with the real seed', ({ pieces }) => {
    for (const piece of pieces) expect(validatePiece(piece, seed)).toEqual([])
  })

  it.each(files)('$file names only documented Strudel functions, and its example calls only documented names', ({ pieces }) => {
    const [piece] = pieces
    if (piece.fn) {
      const r = resolveName(piece.fn, seed)
      expect(r.ok, r.message).toBe(true)
      expect(piece.fn).toBe(r.entry.name)
    }
    for (const name of calledNames(piece.example)) {
      const r = resolveName(name, seed)
      expect(r.ok, r.message ?? name).toBe(true)
    }
  })

  it.each(files)('$file has a docs path from the seed', ({ pieces }) => {
    const [piece] = pieces
    if (piece.fn) expect(piece.docs).toMatch(/^\//)
  })

  it.each(files)('$file macros name real properties', ({ pieces }) => {
    const [piece] = pieces
    const names = piece.props.map((p) => p.name)
    for (const m of piece.macros ?? []) expect(names).toContain(m)
  })
})

describe('head and transform details', () => {
  it('Drum and Notes are heads at stage 0 on a new track, and Drum rhythm is the primary four-on-the-floor kick', () => {
    expect(drum[0].head).toBe(true)
    expect(notes[0].head).toBe(true)
    expect(drum[0].group).toBe('Instruments and kits')
    expect(notes[0].group).toBe('Instruments and kits')
    const rhythm = drum[0].props.find((p) => p.name === 'rhythm')
    expect(rhythm).toMatchObject({ method: 's', type: 'rhythm', primary: true })
    expect(rhythm.default.token).toBe('bd')
    expect(rhythm.default.steps.filter(Boolean)).toHaveLength(4)
  })

  it('Drum kit lists the mirrored banks and none, and variation is 0 to 15', () => {
    const kit = drum[0].props.find((p) => p.name === 'kit')
    expect(kit.type).toBe('kit')
    expect(kit.options.map((o) => o.value)).toEqual(['', 'RolandTR909', 'RolandTR808'])
    expect(drum[0].props.find((p) => p.name === 'variation')).toMatchObject({ method: 'n', min: 0, max: 15 })
  })

  it('Notes prints n with a pattern and the key as a scale', () => {
    expect(notes[0].props.map((p) => [p.method, p.type])).toEqual([['n', 'pattern'], ['scale', 'scale']])
    expect(notes[0].props[0]).toMatchObject({ primary: true, default: '0 2 4 7' })
    expect(notes[0].props[1].default).toBe('g:minor')
  })

  it('Synth is an instrument at stage 2 whose wave is the primary sound choice', () => {
    expect(synth[0].props[0]).toMatchObject({ name: 'wave', method: 's', type: 'sound', primary: true, default: 'sawtooth' })
    expect(synth[0].props[0].options).toEqual(['sawtooth', 'square', 'triangle', 'sine', 'supersaw'])
  })

  it('Add and Subtract take one pattern inside the selected pattern', () => {
    for (const piece of [add[0], subtract[0]]) {
      expect(piece.placement).toBe('in-pattern')
      expect(piece.props).toHaveLength(1)
      expect(piece.props[0].type).toBe('pattern')
    }
  })

  it('Layer is a container of chains that accepts pieces of the four kinds', () => {
    expect(layer[0].kind).toBe('container')
    expect(layer[0].accepts).toEqual(['instrument', 'pattern', 'transform', 'module'])
    expect(layer[0].props[0]).toMatchObject({ name: 'children', type: 'chains' })
  })

  it('Reverse takes no properties', () => {
    expect(reverse[0].props).toEqual([])
  })
})

describe('manifest index', () => {
  it('loads with the new pieces registered by id', () => {
    for (const id of ['drum', 'notes', 'synth', 'faster', 'slower', 'reverse', 'repeat-each', 'resample', 'add', 'subtract', 'layer']) {
      expect(byId(id), id).toBeDefined()
    }
    expect(allPieces.length).toBeGreaterThanOrEqual(11)
  })

  it('finds Resample by its alias seg and by its documented name segment', () => {
    expect(byMethod('seg')?.piece.id).toBe('resample')
    expect(byMethod('segment')?.piece.id).toBe('resample')
  })
})
