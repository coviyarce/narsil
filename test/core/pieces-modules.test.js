import { describe, expect, it } from 'vitest'
import seed from '../../src/core/manifest/seed.json'
import filter from '../../src/core/manifest/pieces/filter.js'
import ampenv from '../../src/core/manifest/pieces/ampenv.js'
import drive from '../../src/core/manifest/pieces/drive.js'
import echo from '../../src/core/manifest/pieces/echo.js'
import space from '../../src/core/manifest/pieces/space.js'
import mixer from '../../src/core/manifest/pieces/mixer.js'
import { resolveName, validatePiece } from '../../src/core/manifest/validate.js'

const modules = [
  { file: 'filter.js', pieces: filter, id: 'filter', stage: 3, group: 'Shape the sound', methods: ['lpf', 'lpq', 'lpenv', 'lpattack', 'lpdecay', 'lpsustain', 'hpf'] },
  { file: 'ampenv.js', pieces: ampenv, id: 'ampenv', stage: 3, group: 'Shape the sound', methods: ['attack', 'decay', 'sustain', 'release'] },
  { file: 'drive.js', pieces: drive, id: 'drive', stage: 3, group: 'Shape the sound', methods: ['distort', 'distortvol', 'distorttype'] },
  { file: 'echo.js', pieces: echo, id: 'echo', stage: 3, group: 'Space', methods: ['delay', 'delaytime', 'delayfeedback'] },
  { file: 'space.js', pieces: space, id: 'space', stage: 3, group: 'Space', methods: ['room', 'roomsize'] },
  { file: 'mixer.js', pieces: mixer, id: 'mixer', stage: 4, group: 'Mix', methods: ['gain', 'pan', 'postgain', 'duckorbit', 'duckdepth', 'duckattack', 'orbit'] }
]

// Every method a Strudel example calls: `.name(` chains and top-level calls such as s( or stack(.
const calledNames = (code) => {
  const names = new Set()
  for (const m of code.matchAll(/\.([A-Za-z][A-Za-z0-9]*)\s*\(/g)) names.add(m[1])
  for (const m of code.matchAll(/(?:^|[^.\w])([A-Za-z][A-Za-z0-9]*)\s*\(/g)) names.add(m[1])
  return [...names]
}

describe('0.1 module pieces', () => {
  it.each(modules)('$file loads as one module piece with the catalogue fields', ({ pieces, id, stage, group }) => {
    expect(Array.isArray(pieces)).toBe(true)
    expect(pieces).toHaveLength(1)
    const [piece] = pieces
    expect(piece.id).toBe(id)
    expect(piece.form).toBe('group')
    expect(piece.kind).toBe('module')
    expect(piece.stage).toBe(stage)
    expect(piece.group).toBe(group)
    expect(piece.placement).toBe('on-track')
    expect(piece.phase).toBe('0.1')
    expect(piece.lifecycle).toBe('narsil')
    expect(piece.icon).toMatch(/^[a-z0-9-]+$/)
    expect(piece.glossary.length).toBeGreaterThan(0)
  })

  it.each(modules)('$file passes validatePiece with the real seed', ({ pieces }) => {
    for (const piece of pieces) {
      expect(validatePiece(piece, seed)).toEqual([])
    }
  })

  it.each(modules)('$file prints only documented method names, and each one is in the seed', ({ pieces, methods }) => {
    const [piece] = pieces
    const printed = piece.props.map((p) => p.method)
    expect(printed).toEqual(methods)
    for (const method of printed) {
      const r = resolveName(method, seed)
      expect(r.ok, r.message).toBe(true)
    }
  })

  it.each(modules)('$file example calls only documented names', ({ pieces }) => {
    const [piece] = pieces
    for (const name of calledNames(piece.example)) {
      const r = resolveName(name, seed)
      // Non-method helpers (note, stack) must still be documented; aliases are never printed.
      expect(r.ok, r.message ?? name).toBe(true)
    }
  })

  it.each(modules)('$file macros name real properties', ({ pieces }) => {
    const [piece] = pieces
    expect(piece.macros.length).toBeGreaterThanOrEqual(2)
    expect(piece.macros.length).toBeLessThanOrEqual(3)
    const names = piece.props.map((p) => p.name)
    for (const m of piece.macros) expect(names).toContain(m)
  })
})

describe('module details', () => {
  it('Filter cutoff is the primary live log control and pairs with resonance on an XY pad', () => {
    const [piece] = filter
    const cutoff = piece.props.find((p) => p.name === 'cutoff')
    expect(cutoff).toMatchObject({ method: 'lpf', min: 20, max: 20000, default: 800, curve: 'log', unit: 'Hz', live: true, primary: true, xy: 'x' })
    expect(piece.props.find((p) => p.name === 'resonance')).toMatchObject({ method: 'lpq', min: 0, max: 50, default: 1, xy: 'y' })
    expect(piece.props.find((p) => p.name === 'lowCut')).toMatchObject({ method: 'hpf', curve: 'log', min: 20, max: 20000, default: 20 })
  })

  it('Drive type lists only the distortion names superdough publishes', () => {
    const [piece] = drive
    const type = piece.props.find((p) => p.name === 'type')
    expect(type.type).toBe('enum')
    const values = type.options.map((o) => o.value)
    expect(values).toEqual(['scurve', 'soft', 'hard', 'cubic', 'diode', 'asym', 'fold', 'sinefold', 'chebyshev'])
    expect(values).toContain(type.default)
  })

  it('Mixer orbit is hidden, and the mixer level is the primary live control', () => {
    const [piece] = mixer
    expect(piece.props.find((p) => p.name === 'orbit')).toMatchObject({ method: 'orbit', type: 'number', hidden: true })
    expect(piece.props.find((p) => p.name === 'level')).toMatchObject({ method: 'gain', live: true, primary: true })
  })

  it('Mixer duck defaults match the engine, and the duck depth is a knob', () => {
    const [piece] = mixer
    expect(piece.props.find((p) => p.name === 'duckDepth').default).toBe(1)
    expect(piece.props.find((p) => p.name === 'duckAttack').default).toBe(0.1)
    expect(piece.props.find((p) => p.name === 'level')).toMatchObject({ label: 'Level', default: 1 })
    expect(piece.macros).toEqual(['level', 'pan', 'duckDepth'])
  })

  it('Amp envelope prints all four stages together with the engine release default', () => {
    const [piece] = ampenv
    for (const name of ['attack', 'decay', 'sustain', 'release']) {
      expect(piece.props.find((p) => p.name === name).primary).toBe(true)
    }
    expect(piece.props.find((p) => p.name === 'release').default).toBe(0.01)
  })

  it('Echo feedback stops at 0.95 and Filter envelope allows negative amounts', () => {
    expect(echo[0].props.find((p) => p.name === 'feedback').max).toBe(0.95)
    expect(filter[0].props.find((p) => p.name === 'envelope')).toMatchObject({ min: -9, max: 9, default: 0 })
  })

  it('Echo mix and Space mix are the primary live controls', () => {
    expect(echo[0].props.find((p) => p.primary)).toMatchObject({ method: 'delay', live: true })
    expect(space[0].props.find((p) => p.primary)).toMatchObject({ method: 'room', live: true })
  })
})

describe('index loading', () => {
  it('imports the manifest index without throwing and includes the six modules', async () => {
    const index = await import('../../src/core/manifest/index.js')
    const ids = ['filter', 'ampenv', 'drive', 'echo', 'space', 'mixer']
    for (const id of ids) expect(index.byId(id)).toBeDefined()
  })
})
