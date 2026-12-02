import { describe, expect, it } from 'vitest'
import {
  addLayer, addPiece, createHistory, createPiece, createProgram, createTrack, deriveLabel, duplicate, findNode, isValidLabel,
  movePiece, removePiece, setProp, setTrackState, tracksOf, uniqueLabel, validateProgram, walk, wrap
} from '../../src/core/tree/index.js'
import { deepFreeze } from '../../src/core/tree/immutable.js'
import { fixtureManifest as M, DUCK } from './tree-fixture.js'

const ok = (r) => {
  expect(r.refused, r.refused).toBeUndefined()
  return r
}
/** Run a command, check the inverse restores the previous program exactly and the result validates. */
const json = (x) => JSON.parse(JSON.stringify(x))
const thaw = (x) => structuredClone(x) // programs from commands are deep-frozen; a test that edits one thaws a copy
const run = (program, command, ...args) => {
  expect(Object.isFrozen(program)).toBe(true) // every input is frozen, so an in-place mutation would throw
  const r = ok(command(program, M, ...args))
  expect(json(r.inverse)).toEqual(json(program))
  expect(Object.isFrozen(r.program)).toBe(true)
  expect(validateProgram(r.program, M)).toEqual([])
  return r.program
}
const add = (p, req) => run(p, addPiece, req)
const track = (p, label) => tracksOf(p).find((t) => t.label === label)
const linkIds = (t) => t.chain.links.map((l) => l.piece)

const withKick = () => add(createProgram(), { pieceId: 'drum', displayName: 'Kick' })

describe('factories', () => {
  it('createProgram has a Tempo, the Voice and empty meta', () => {
    const p = createProgram()
    expect(p.children.map((c) => c.type)).toEqual(['tempo'])
    expect(p.voice.type).toBe('voice')
    expect(validateProgram(p, M)).toEqual([])
  })

  it('createPiece fills defaults from the manifest and skips the hidden orbit', () => {
    const f = createPiece(M, 'filter')
    expect(f.props.cutoff).toEqual({ t: 'num', v: 800 })
    expect(f.props.resonance).toEqual({ t: 'num', v: 1 })
    const m = createPiece(M, 'mixer')
    expect(m.props.level).toEqual({ t: 'num', v: 1 })
    expect('orbit' in m.props).toBe(false)
    expect(DUCK in m.props).toBe(false)
    const d = createPiece(M, 'drum')
    expect(d.props.steps).toMatchObject({ t: 'rhythm', bars: 1, token: 'bd' })
    expect(d.props.steps.steps).toHaveLength(16)
    expect(() => createPiece(M, 'nope')).toThrow(/Unknown piece/)
  })

  it('createTrack gives a track exactly one Mixer, last', () => {
    const t = createTrack(M, { pieceId: 'drum', displayName: 'Kick' })
    expect(t).toMatchObject({ type: 'track', label: 'kick', orbit: 1, state: 'on', leading: '' })
    expect(t.chain.head.piece).toBe('drum')
    expect(t.chain.links.map((l) => l.piece)).toEqual(['mixer'])
    expect(() => createTrack(M, { pieceId: 'filter' })).toThrow(/cannot start a track/)
  })
})

describe('labels', () => {
  it('derives lower-case identifiers from display names', () => {
    expect(deriveLabel('Kick Drum!')).toBe('kickdrum')
    expect(deriveLabel('808 Bass')).toBe('bass')
    expect(deriveLabel('Café Pad')).toBe('cafepad')
    expect(deriveLabel('___')).toBe('track')
    expect(deriveLabel('S')).toBe('s')
  })
  it('de-duplicates and avoids reserved words', () => {
    expect(uniqueLabel('kick', ['kick'])).toBe('kick2')
    expect(uniqueLabel('kick', ['kick', 'kick2'])).toBe('kick3')
    expect(uniqueLabel('Class', [])).toBe('class2')
    expect(uniqueLabel('new', [])).toBe('new2')
  })
  it('isValidLabel', () => {
    for (const l of ['kick', 'k1', 'kick22']) expect(isValidLabel(l)).toBe(true)
    for (const l of ['Kick', '1k', 'kick_', '_kick', 'if', '', 'a b']) expect(isValidLabel(l)).toBe(false)
  })
  it('two tracks with one name get kick and kick2', () => {
    let p = withKick()
    p = add(p, { pieceId: 'drum', displayName: 'Kick' })
    expect(tracksOf(p).map((t) => t.label)).toEqual(['kick', 'kick2'])
  })
})

describe('addPiece', () => {
  it('new-track: lowest free orbit, kept for life; fills a freed orbit', () => {
    let p = add(createProgram(), { pieceId: 'drum', displayName: 'a' })
    p = add(p, { pieceId: 'notes', displayName: 'b' })
    p = add(p, { pieceId: 'drum', displayName: 'c' })
    expect(tracksOf(p).map((t) => t.orbit)).toEqual([1, 2, 3])
    p = run(p, removePiece, { nodeId: track(p, 'b').id })
    expect(tracksOf(p).map((t) => t.orbit)).toEqual([1, 3])
    p = add(p, { pieceId: 'drum', displayName: 'd' })
    expect(track(p, 'd').orbit).toBe(2)
    expect(track(p, 'c').orbit).toBe(3)
  })

  it('new-track goes below the selected track and records the display name', () => {
    let p = add(createProgram(), { pieceId: 'drum', displayName: 'a' })
    p = add(p, { pieceId: 'drum', displayName: 'b' })
    p = add(p, { pieceId: 'notes', displayName: 'Mid Line', trackId: track(p, 'a').id })
    expect(tracksOf(p).map((t) => t.label)).toEqual(['a', 'midline', 'b'])
    expect(p.meta.displayNames[track(p, 'midline').id]).toBe('Mid Line')
  })

  it('on-track inserts at the end of its stage, before the Mixer', () => {
    let p = withKick()
    const id = tracksOf(p)[0].id
    p = add(p, { pieceId: 'filter', trackId: id })
    p = add(p, { pieceId: 'synth', trackId: id })
    p = add(p, { pieceId: 'fast', trackId: id })
    p = add(p, { pieceId: 'echo', trackId: id })
    p = add(p, { pieceId: 'slow', trackId: id })
    expect(linkIds(tracksOf(p)[0])).toEqual(['fast', 'slow', 'synth', 'filter', 'echo', 'mixer'])
  })

  it('in-pattern turns a plain pattern into a nested chain and adds at the end of the stage', () => {
    let p = add(createProgram(), { pieceId: 'notes', displayName: 'acid' })
    const notes = tracksOf(p)[0].chain.head
    p = add(p, { pieceId: 'add', patternOf: { nodeId: notes.id, prop: 'pattern' } })
    const v = tracksOf(p)[0].chain.head.props.pattern
    expect(v.t).toBe('chain')
    expect(v.chain.head).toMatchObject({ type: 'literal', value: { t: 'mini', src: '0 2 4' } })
    expect(v.chain.links.map((l) => l.piece)).toEqual(['add'])
    p = add(p, { pieceId: 'add', chainId: v.chain.id })
    expect(tracksOf(p)[0].chain.head.props.pattern.chain.links).toHaveLength(2)
  })

  it('refuses illegal adds with a plain reason', () => {
    const p = withKick()
    const id = tracksOf(p)[0].id
    const cases = [
      [{ pieceId: 'nope' }, /no piece called/],
      [{ pieceId: 'filter' }, /Select a track first/],
      [{ pieceId: 'filter', trackId: 'zzz' }, /not in the project/],
      [{ pieceId: 'mixer', trackId: id }, /already has a Mixer/],
      [{ pieceId: 'add', trackId: id }, /inside a pattern/],
      [{ pieceId: 'add', chainId: tracksOf(p)[0].chain.id }, /inside a pattern/],
      [{ pieceId: 'drum', trackId: 'zzz' }, /not in the project/],
      [{ pieceId: 'fast', chainId: 'zzz' }, /not in the project/]
    ]
    for (const [req, reason] of cases) {
      const r = addPiece(p, M, req)
      expect(r.refused, JSON.stringify(req)).toMatch(reason)
    }
    const q = add(p, { pieceId: 'synth', trackId: id })
    expect(addPiece(q, M, { pieceId: 'synth', trackId: id }).refused).toMatch(/already has a Synth/)
  })

  it('refuses a transform inside a layer-less nested pattern and a pattern piece on the wrong property', () => {
    let p = add(createProgram(), { pieceId: 'notes', displayName: 'n' })
    const id = tracksOf(p)[0].id
    p = add(p, { pieceId: 'add', patternOf: { nodeId: tracksOf(p)[0].chain.head.id, prop: 'pattern' } })
    const nested = tracksOf(p)[0].chain.head.props.pattern.chain
    expect(addPiece(p, M, { pieceId: 'fast', chainId: nested.id }).refused).toMatch(/goes on a track/)
    expect(addPiece(p, M, { pieceId: 'add', patternOf: { nodeId: id, prop: 'scale' } }).refused).toMatch(/Select a Notes pattern/)
  })

  it('does not change the program it was given', () => {
    const p = withKick()
    const before = structuredClone(p)
    addPiece(p, M, { pieceId: 'drum' })
    expect(p).toEqual(before)
  })
})

describe('removePiece', () => {
  it('removes a link and round-trips', () => {
    let p = withKick()
    const id = tracksOf(p)[0].id
    p = add(p, { pieceId: 'filter', trackId: id })
    const f = tracksOf(p)[0].chain.links[0]
    expect(removePiece(p, M, { nodeId: f.id }).inverse).toEqual(p)
    p = run(p, removePiece, { nodeId: f.id })
    expect(linkIds(tracksOf(p)[0])).toEqual(['mixer'])
  })

  it('never removes a Mixer', () => {
    const p = withKick()
    const mixer = tracksOf(p)[0].chain.links.at(-1)
    expect(removePiece(p, M, { nodeId: mixer.id }).refused).toMatch(/always has a Mixer/)
  })

  it('removing the head removes the track and tidies meta', () => {
    let p = withKick()
    const t = tracksOf(p)[0]
    p = thaw(p)
    p.meta.colors[t.id] = 'red'
    p.meta.pinned.push({ nodeId: t.chain.links[0].id, prop: 'level' })
    deepFreeze(p)
    p = run(p, removePiece, { nodeId: t.chain.head.id })
    expect(tracksOf(p)).toHaveLength(0)
    expect(p.meta.displayNames).toEqual({})
    expect(p.meta.colors).toEqual({})
    expect(p.meta.pinned).toEqual([])
  })

  it('refuses the start of a pattern, Tempo and the Voice', () => {
    let p = add(createProgram(), { pieceId: 'notes' })
    p = add(p, { pieceId: 'add', patternOf: { nodeId: tracksOf(p)[0].chain.head.id, prop: 'pattern' } })
    const lit = tracksOf(p)[0].chain.head.props.pattern.chain.head
    expect(removePiece(p, M, { nodeId: lit.id }).refused).toMatch(/starting value/)
    expect(removePiece(p, M, { nodeId: p.children[0].id }).refused).toBeDefined()
    expect(removePiece(p, M, { nodeId: p.voice.id }).refused).toBeDefined()
    expect(removePiece(p, M, { nodeId: 'zzz' }).refused).toMatch(/not in the project/)
  })

  it('deleting a track clears the ducks that pointed at it, and the inverse restores them', () => {
    let p = add(createProgram(), { pieceId: 'drum', displayName: 'acid' })
    p = add(p, { pieceId: 'drum', displayName: 'kick' })
    const [acid, kick] = tracksOf(p)
    const mixer = kick.chain.links.at(-1)
    p = run(p, setProp, { nodeId: mixer.id, prop: DUCK, value: { t: 'track', ref: acid.id } })
    expect(findNode(p, mixer.id).node.props[DUCK]).toEqual({ t: 'track', ref: acid.id })
    const r = ok(removePiece(p, M, { nodeId: acid.id }))
    expect(validateProgram(r.program, M)).toEqual([])
    expect(DUCK in findNode(r.program, mixer.id).node.props).toBe(false)
    expect(r.inverse).toEqual(p)
    expect(findNode(r.inverse, mixer.id).node.props[DUCK].ref).toBe(acid.id)
  })
})

describe('movePiece', () => {
  const setup = () => {
    let p = withKick()
    const id = tracksOf(p)[0].id
    for (const pieceId of ['fast', 'slow', 'filter', 'echo']) p = add(p, { pieceId, trackId: id })
    return p
  }
  it('moves within its stage and round-trips', () => {
    let p = setup()
    const slow = tracksOf(p)[0].chain.links.find((l) => l.piece === 'slow')
    p = run(p, movePiece, { nodeId: slow.id, toIndex: 0 })
    expect(linkIds(tracksOf(p)[0])).toEqual(['slow', 'fast', 'filter', 'echo', 'mixer'])
    const echo = tracksOf(p)[0].chain.links.find((l) => l.piece === 'echo')
    p = run(p, movePiece, { nodeId: echo.id, toIndex: 0 })
    expect(linkIds(tracksOf(p)[0])).toEqual(['slow', 'fast', 'echo', 'filter', 'mixer'])
  })
  it('refuses to leave the stage, to move the Mixer or the head, and no-ops', () => {
    const p = setup()
    const links = tracksOf(p)[0].chain.links
    const fast = links.find((l) => l.piece === 'fast')
    expect(movePiece(p, M, { nodeId: fast.id, toIndex: 2 }).refused).toBe('Pick a place from 1 to 2 among the pieces of this stage.')
    expect(movePiece(p, M, { nodeId: fast.id, toIndex: NaN }).refused).not.toMatch(/NaN/)
    const same = movePiece(p, M, { nodeId: fast.id, toIndex: 0 })
    expect(same).toMatchObject({ noop: true })
    expect(same.program).toBe(p)
    expect(movePiece(p, M, { nodeId: links.at(-1).id, toIndex: 0 }).refused).toMatch(/Mixer/)
    expect(movePiece(p, M, { nodeId: tracksOf(p)[0].chain.head.id, toIndex: 0 }).refused).toMatch(/Only a piece in a chain/)
  })
})

describe('setProp', () => {
  it('sets, clamps and clears, round-tripping each time', () => {
    let p = withKick()
    const id = tracksOf(p)[0].id
    p = add(p, { pieceId: 'filter', trackId: id })
    const f = tracksOf(p)[0].chain.links[0]
    p = run(p, setProp, { nodeId: f.id, prop: 'cutoff', value: { t: 'num', v: 900 } })
    expect(findNode(p, f.id).node.props.cutoff.v).toBe(900)
    p = run(p, setProp, { nodeId: f.id, prop: 'cutoff', value: { t: 'num', v: 999999 } })
    expect(findNode(p, f.id).node.props.cutoff.v).toBe(20000)
    p = run(p, setProp, { nodeId: f.id, prop: 'cutoff', value: { t: 'live', v: 900, min: 100, max: 2000 } })
    expect(findNode(p, f.id).node.props.cutoff.t).toBe('live')
    p = run(p, setProp, { nodeId: f.id, prop: 'cutoff', value: null })
    expect('cutoff' in findNode(p, f.id).node.props).toBe(false)
  })
  it('sets the tempo, clamped', () => {
    let p = createProgram()
    const tempo = p.children[0]
    p = run(p, setProp, { nodeId: tempo.id, prop: 'bpm', value: { t: 'num', v: 140 } })
    expect(p.children[0].bpm).toBe(140)
    p = run(p, setProp, { nodeId: tempo.id, prop: 'bpm', value: { t: 'num', v: 9999 } })
    expect(p.children[0].bpm).toBe(300)
  })
  it('refuses wrong shapes, unknown props, ducking itself and no-ops', () => {
    let p = withKick()
    const t = tracksOf(p)[0]
    const mixer = t.chain.links[0]
    expect(setProp(p, M, { nodeId: mixer.id, prop: 'nope', value: { t: 'num', v: 1 } }).refused).toMatch(/no property/)
    expect(setProp(p, M, { nodeId: mixer.id, prop: 'level', value: { t: 'name', v: 'x' } }).refused).toMatch(/does not take/)
    expect(setProp(p, M, { nodeId: mixer.id, prop: 'level', value: { t: 'num', v: NaN } }).refused).toMatch(/needs a number/)
    expect(setProp(p, M, { nodeId: mixer.id, prop: DUCK, value: { t: 'track', ref: t.id } }).refused).toMatch(/duck itself/)
    expect(setProp(p, M, { nodeId: mixer.id, prop: DUCK, value: { t: 'track', ref: 'zzz' } }).refused).toMatch(/not in the project/)
    expect(setProp(p, M, { nodeId: mixer.id, prop: 'level', value: { t: 'num', v: 1 } }).refused).toMatch(/Nothing changed/)
    expect(setProp(p, M, { nodeId: 'zzz', prop: 'level', value: { t: 'num', v: 1 } }).refused).toMatch(/not in the project/)
  })
})

describe('setTrackState', () => {
  it('sets mute and solo, round-trips, refuses unknowns and no-ops', () => {
    let p = withKick()
    const id = tracksOf(p)[0].id
    p = run(p, setTrackState, { trackId: id, state: 'mute' })
    expect(tracksOf(p)[0].state).toBe('mute')
    p = run(p, setTrackState, { trackId: id, state: 'solo' })
    expect(setTrackState(p, M, { trackId: id, state: 'solo' }).refused).toMatch(/Nothing changed/)
    expect(setTrackState(p, M, { trackId: id, state: 'loud' }).refused).toBeDefined()
    expect(setTrackState(p, M, { trackId: 'zzz', state: 'on' }).refused).toMatch(/not in the project/)
  })
})

describe('duplicate', () => {
  it('copies with a new label, orbit and all-new ids; the duck stays', () => {
    let p = add(createProgram(), { pieceId: 'drum', displayName: 'acid' })
    p = add(p, { pieceId: 'drum', displayName: 'kick' })
    const [acid, kick] = tracksOf(p)
    p = add(p, { pieceId: 'filter', trackId: kick.id })
    p = run(p, setProp, { nodeId: kick.chain.links.at(-1).id, prop: DUCK, value: { t: 'track', ref: acid.id } })
    p = run(p, duplicate, { trackId: kick.id })
    const tr = tracksOf(p)
    expect(tr.map((t) => t.label)).toEqual(['acid', 'kick', 'kick2'])
    expect(tr.map((t) => t.orbit)).toEqual([1, 2, 3])
    const [, a, b] = tr
    const idsOf = (t) => [...walk({ ...p, children: [t] })].map((f) => f.node.id).filter((i) => i !== p.id && i !== p.voice.id)
    expect(idsOf(a).filter((i) => idsOf(b).includes(i))).toEqual([])
    expect(b.chain.links.map((l) => l.piece)).toEqual(['filter', 'mixer'])
    expect(b.chain.links.at(-1).props[DUCK].ref).toBe(acid.id)
    expect(p.meta.displayNames[b.id]).toBe('kick copy')
    expect(duplicate(p, M, { trackId: 'zzz' }).refused).toBeDefined()
  })
})

describe('wrap', () => {
  it('moves head, transforms and Synth into a layer; modules and the Mixer stay outside', () => {
    let p = add(createProgram(), { pieceId: 'notes', displayName: 'pad' })
    const id = tracksOf(p)[0].id
    for (const pieceId of ['filter', 'synth', 'fast']) p = add(p, { pieceId, trackId: id })
    p = run(p, wrap, { trackId: id })
    const t = tracksOf(p)[0]
    expect(t.chain.head.piece).toBe('layer')
    expect(t.chain.links.map((l) => l.piece)).toEqual(['filter', 'mixer'])
    const inner = t.chain.head.props.chains.chains[0]
    expect(inner.head.piece).toBe('notes')
    expect(inner.links.map((l) => l.piece)).toEqual(['fast', 'synth'])
    expect(t.orbit).toBe(1) // children share the track's orbit: they have none of their own
    expect(wrap(p, M, { trackId: id }).refused).toMatch(/already layered/)
    expect(wrap(p, M, { trackId: 'zzz' }).refused).toBeDefined()
  })
  it('lets a piece be added inside the layer', () => {
    let p = add(createProgram(), { pieceId: 'notes' })
    const id = tracksOf(p)[0].id
    p = run(p, wrap, { trackId: id })
    const inner = tracksOf(p)[0].chain.head.props.chains.chains[0]
    p = add(p, { pieceId: 'synth', chainId: inner.id })
    expect(tracksOf(p)[0].chain.head.props.chains.chains[0].links.map((l) => l.piece)).toEqual(['synth'])
  })
})

describe('history', () => {
  it('apply, undo, redo', () => {
    const h = createHistory(createProgram())
    const start = h.program
    h.apply((p) => addPiece(p, M, { pieceId: 'drum', displayName: 'kick' }))
    h.apply((p) => addPiece(p, M, { pieceId: 'drum', displayName: 'hats' }))
    expect(tracksOf(h.program)).toHaveLength(2)
    h.undo()
    expect(tracksOf(h.program)).toHaveLength(1)
    h.redo()
    expect(tracksOf(h.program)).toHaveLength(2)
    h.undo()
    h.undo()
    expect(h.program).toEqual(start)
    expect(h.canUndo).toBe(false)
    expect(h.undo()).toBeNull()
    h.redo()
    h.apply((p) => addPiece(p, M, { pieceId: 'notes' }))
    expect(h.canRedo).toBe(false)
  })
  it('a refused command changes nothing', () => {
    const h = createHistory(createProgram())
    const r = h.apply((p) => addPiece(p, M, { pieceId: 'filter' }))
    expect(r.refused).toBeDefined()
    expect(h.canUndo).toBe(false)
  })
  it('a knob drag is one undo step, closed by commit()', () => {
    const h = createHistory(createProgram())
    h.apply((p) => addPiece(p, M, { pieceId: 'drum', displayName: 'kick' }))
    const t = tracksOf(h.program)[0]
    h.apply((p) => addPiece(p, M, { pieceId: 'filter', trackId: t.id }))
    const f = tracksOf(h.program)[0].chain.links[0]
    const before = h.program
    for (const v of [100, 200, 300, 400]) h.apply((p) => setProp(p, M, { nodeId: f.id, prop: 'cutoff', value: { t: 'num', v } }))
    h.commit()
    expect(findNode(h.program, f.id).node.props.cutoff.v).toBe(400)
    h.apply((p) => setProp(p, M, { nodeId: f.id, prop: 'cutoff', value: { t: 'num', v: 500 } }))
    h.commit()
    h.undo()
    expect(findNode(h.program, f.id).node.props.cutoff.v).toBe(400)
    h.undo()
    expect(h.program).toEqual(before)
    h.redo()
    expect(findNode(h.program, f.id).node.props.cutoff.v).toBe(400)
  })
  it('a different property or command ends the coalescing', () => {
    const h = createHistory(createProgram())
    h.apply((p) => addPiece(p, M, { pieceId: 'drum' }))
    const t = tracksOf(h.program)[0]
    h.apply((p) => addPiece(p, M, { pieceId: 'filter', trackId: t.id }))
    const f = tracksOf(h.program)[0].chain.links[0]
    h.apply((p) => setProp(p, M, { nodeId: f.id, prop: 'cutoff', value: { t: 'num', v: 100 } }))
    h.apply((p) => setProp(p, M, { nodeId: f.id, prop: 'resonance', value: { t: 'num', v: 5 } }))
    h.undo()
    expect(findNode(h.program, f.id).node.props.cutoff.v).toBe(100)
    expect(findNode(h.program, f.id).node.props.resonance.v).toBe(1)
  })
})

describe('validateProgram', () => {
  const good = () => {
    let p = add(createProgram(), { pieceId: 'drum', displayName: 'a' })
    return thaw(add(p, { pieceId: 'drum', displayName: 'b' }))
  }
  const messages = (p) => validateProgram(p, M).map((x) => x.message).join('\n')
  it('accepts a sound program', () => expect(validateProgram(good(), M)).toEqual([]))
  it('catches labels and orbits', () => {
    const p = good()
    p.children[2].label = p.children[1].label
    p.children[2].orbit = p.children[1].orbit
    expect(messages(p)).toMatch(/label 'a' is also used/)
    expect(messages(p)).toMatch(/orbit 1 is also used/)
    p.children[1].label = 'Bad_'
    expect(messages(p)).toMatch(/must match/)
    p.children[1].label = 'class'
    expect(messages(p)).toMatch(/reserved word/)
  })
  it('catches Mixer and stage problems', () => {
    let p = good()
    p.children[1].chain.links = []
    expect(messages(p)).toMatch(/exactly one Mixer, found 0/)
    p = good()
    p.children[1].chain.links.push(structuredClone(p.children[1].chain.links[0]))
    expect(messages(p)).toMatch(/exactly one Mixer, found 2/)
    p = good()
    p.children[1].chain.links.unshift(createPiece(M, 'filter', p), createPiece(M, 'fast', p))
    expect(messages(p)).toMatch(/out of order/)
    p = good()
    p.children[1].chain.links.push(createPiece(M, 'filter', p))
    expect(messages(p)).toMatch(/Mixer must be last/)
  })
  it('catches bad duck references and duplicate ids', () => {
    const p = good()
    p.children[1].chain.links[0].props[DUCK] = { t: 'track', ref: 'gone' }
    expect(messages(p)).toMatch(/not a track/)
    p.children[1].chain.links[0].props[DUCK] = { t: 'track', ref: p.children[1].id }
    expect(messages(p)).toMatch(/duck itself/)
    p.children[2].id = p.children[1].id
    expect(messages(p)).toMatch(/duplicate id/)
  })
})

describe('ids are never reused', () => {
  it('a deleted id does not come back', () => {
    let p = add(createProgram(), { pieceId: 'drum', displayName: 'a' })
    const gone = tracksOf(p)[0]
    const removed = [gone.id, gone.chain.id, ...gone.chain.links.map((l) => l.id)]
    p = run(p, removePiece, { nodeId: gone.id })
    p = add(p, { pieceId: 'drum', displayName: 'b' })
    const fresh = [...walk(p, M)].map((f) => f.node.id)
    for (const id of removed) expect(fresh).not.toContain(id)
    expect(p.meta.nextId).toBeGreaterThan(Math.max(...fresh.map((i) => Number(i.slice(1)))))
  })
  it('undo, a new command, undo and redo cannot collide', () => {
    const h = createHistory(createProgram())
    h.apply((p) => addPiece(p, M, { pieceId: 'drum', displayName: 'a' }))
    h.undo()
    h.apply((p) => addPiece(p, M, { pieceId: 'drum', displayName: 'b' }))
    h.apply((p) => addPiece(p, M, { pieceId: 'drum', displayName: 'c' }))
    expect(validateProgram(h.program, M)).toEqual([])
    h.undo()
    h.redo()
    expect(validateProgram(h.program, M)).toEqual([])
    const ids = [...walk(h.program, M)].map((f) => f.node.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('validateProgram flags a counter that is not ahead of every id', () => {
    const p = thaw(withKick())
    p.meta.nextId = 2
    expect(validateProgram(p, M).map((x) => x.message).join()).toMatch(/nextId/)
  })
})

describe('hidden properties', () => {
  it('setProp refuses them and validate flags a stored one', () => {
    const p = withKick()
    const mixer = tracksOf(p)[0].chain.links.at(-1)
    expect(setProp(p, M, { nodeId: mixer.id, prop: 'orbit', value: { t: 'num', v: 3 } }).refused).toMatch(/set automatically/)
    const q = thaw(p)
    q.children[1].chain.links.at(-1).props.orbit = { t: 'num', v: 3 }
    expect(validateProgram(q, M).map((x) => x.message).join()).toMatch(/hidden property 'orbit'/)
  })
})

describe('pattern chains and track chains stay apart', () => {
  const patternSetup = () => {
    let p = add(createProgram(), { pieceId: 'notes', displayName: 'acid' })
    p = add(p, { pieceId: 'add', patternOf: { nodeId: tracksOf(p)[0].chain.head.id, prop: 'pattern' } })
    return p
  }
  it('Add goes into a nested pattern chain (by chainId and by patternOf)', () => {
    let p = patternSetup()
    const nested = tracksOf(p)[0].chain.head.props.pattern.chain
    p = add(p, { pieceId: 'add', chainId: nested.id })
    p = add(p, { pieceId: 'add', patternOf: { nodeId: tracksOf(p)[0].chain.head.id, prop: 'pattern' } })
    expect(tracksOf(p)[0].chain.head.props.pattern.chain.links).toHaveLength(3)
  })
  it('a module or transform cannot land in a pattern chain', () => {
    const p = patternSetup()
    const nested = tracksOf(p)[0].chain.head.props.pattern.chain
    for (const pieceId of ['filter', 'fast', 'synth', 'echo']) {
      expect(addPiece(p, M, { pieceId, chainId: nested.id }).refused, pieceId).toMatch(/not inside a pattern/)
    }
  })
  it('Add cannot land on a track chain or a layer chain', () => {
    let p = patternSetup()
    expect(addPiece(p, M, { pieceId: 'add', chainId: tracksOf(p)[0].chain.id }).refused).toMatch(/not a pattern/)
    p = add(p, { pieceId: 'layer', displayName: 'l' })
    p = run(p, addLayer, { containerId: tracksOf(p)[1].chain.head.id, pieceId: 'drum' })
    const layerChain = tracksOf(p)[1].chain.head.props.chains.chains[0]
    expect(addPiece(p, M, { pieceId: 'add', chainId: layerChain.id }).refused).toMatch(/not a pattern/)
    p = add(p, { pieceId: 'synth', chainId: layerChain.id })
    expect(tracksOf(p)[1].chain.head.props.chains.chains[0].links).toHaveLength(1)
  })
  it('validateProgram flags misplaced links', () => {
    const p = thaw(patternSetup())
    p.children[1].chain.head.props.pattern.chain.links.push(createPiece(M, 'filter', p))
    expect(validateProgram(p, M).map((x) => x.message).join()).toMatch(/cannot sit inside a pattern/)
  })
})

describe('structure is shared, not copied', () => {
  it('a change leaves every other track and the other statements identical', () => {
    let p = add(createProgram(), { pieceId: 'drum', displayName: 'a' })
    p = add(p, { pieceId: 'drum', displayName: 'b' })
    const [a, b] = tracksOf(p)
    const q = run(p, setProp, { nodeId: a.chain.links[0].id, prop: 'level', value: { t: 'num', v: 0.5 } })
    expect(tracksOf(q)[1]).toBe(b)
    expect(q.children[0]).toBe(p.children[0])
    expect(q.voice).toBe(p.voice)
    expect(tracksOf(q)[0]).not.toBe(a)
    expect(tracksOf(q)[0].chain.head).toBe(a.chain.head)
  })
  it('programs are deep-frozen, so an in-place edit throws', () => {
    const p = withKick()
    expect(() => {
      tracksOf(p)[0].label = 'x'
    }).toThrow()
    expect(() => {
      p.meta.displayNames.zzz = 'x'
    }).toThrow()
  })
})

describe('raw nodes', () => {
  it('a top-level raw statement can be removed', () => {
    let p = thaw(withKick())
    p.children.push({ type: 'raw', id: 'n900', src: 'hush()' })
    p.meta.nextId = 901
    deepFreeze(p)
    p = run(p, removePiece, { nodeId: 'n900' })
    expect(p.children.some((c) => c.type === 'raw')).toBe(false)
  })
  it('a raw link can be removed but never moved', () => {
    let p = thaw(withKick())
    p.children[1].chain.links.unshift({ type: 'raw', id: 'n901', src: '.foo()' })
    p.meta.nextId = 902
    deepFreeze(p)
    expect(movePiece(p, M, { nodeId: 'n901', toIndex: 0 }).refused).toMatch(/by hand/)
    p = run(p, removePiece, { nodeId: 'n901' })
    expect(tracksOf(p)[0].chain.links).toHaveLength(1)
  })
})

describe('voice and master properties', () => {
  const setup = () => {
    const p = thaw(withKick())
    p.children.push({ type: 'master', id: 'n900', props: {} })
    p.meta.nextId = 901
    return deepFreeze(p)
  }
  it('take the numbers the engine contract names and nothing else', () => {
    let p = setup()
    p = run(p, setProp, { nodeId: p.voice.id, prop: 'echo', value: { t: 'num', v: 0.3 } })
    p = run(p, setProp, { nodeId: p.voice.id, prop: 'mode', value: { t: 'name', v: 'wet' } })
    expect(p.voice.mode).toBe('wet')
    p = run(p, setProp, { nodeId: 'n900', prop: 'djf', value: { t: 'live', v: 0.5, min: 0, max: 1 } })
    expect(setProp(p, M, { nodeId: p.voice.id, prop: 'nope', value: { t: 'num', v: 1 } }).refused).toMatch(/no property/)
    expect(setProp(p, M, { nodeId: p.voice.id, prop: 'echo', value: { t: 'name', v: 'x' } }).refused).toMatch(/number/)
    expect(setProp(p, M, { nodeId: p.voice.id, prop: 'mode', value: { t: 'name', v: 'loud' } }).refused).toMatch(/off, wet or full/)
    expect(setProp(p, M, { nodeId: 'n900', prop: 'x', value: { t: 'num', v: 1 } }).refused).toMatch(/no property/)
  })
  it('a chain value arrives with fresh ids', () => {
    let p = add(createProgram(), { pieceId: 'notes', displayName: 'n' })
    const host = tracksOf(p)[0].chain.head
    p = add(p, { pieceId: 'add', patternOf: { nodeId: host.id, prop: 'pattern' } })
    const existing = tracksOf(p)[0].chain.head.props.pattern
    p = run(p, setProp, { nodeId: host.id, prop: 'pattern', value: structuredClone(existing) })
    const ids = [...walk(p, M)].map((f) => f.node.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(tracksOf(p)[0].chain.head.props.pattern.chain.id).not.toBe(existing.chain.id)
  })
})

describe('addLayer', () => {
  it('adds layers to a container, refuses what it does not take', () => {
    let p = add(createProgram(), { pieceId: 'layer', displayName: 'l' })
    const lay = tracksOf(p)[0].chain.head
    p = run(p, addLayer, { containerId: lay.id, pieceId: 'drum' })
    p = run(p, addLayer, { containerId: lay.id, pieceId: 'notes' })
    expect(tracksOf(p)[0].chain.head.props.chains.chains.map((c) => c.head.piece)).toEqual(['drum', 'notes'])
    expect(addLayer(p, M, { containerId: lay.id, pieceId: 'filter' }).refused).toMatch(/cannot start a layer/)
    expect(addLayer(p, M, { containerId: tracksOf(p)[0].id, pieceId: 'drum' }).refused).toMatch(/does not hold layers/)
  })
})

describe('history commit', () => {
  it('a drag that ends at its start leaves no step', () => {
    const h = createHistory(createProgram())
    h.apply((p) => addPiece(p, M, { pieceId: 'drum' }))
    const level = tracksOf(h.program)[0].chain.links[0]
    h.commit()
    for (const v of [0.2, 0.5, 1]) h.apply((p) => setProp(p, M, { nodeId: level.id, prop: 'level', value: { t: 'num', v } }))
    h.commit()
    h.undo()
    expect(tracksOf(h.program)).toHaveLength(0) // the drag left no step, so this undid the add
  })
})

describe('labels on duplicate', () => {
  it('kick, kick2, kick3: a copy of kick2 is kick3', () => {
    let p = withKick()
    p = run(p, duplicate, { trackId: tracksOf(p)[0].id })
    p = run(p, duplicate, { trackId: track(p, 'kick2').id })
    expect(tracksOf(p).map((t) => t.label).sort()).toEqual(['kick', 'kick2', 'kick3'])
    expect(uniqueLabel('kick2', ['kick2'])).toBe('kick3')
  })
})
