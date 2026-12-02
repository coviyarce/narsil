import { describe, expect, it } from 'vitest'
import {
  addPiece, createHistory, createPiece, createProgram, createTrack, deriveLabel, duplicate, findNode, isValidLabel,
  movePiece, removePiece, setProp, setTrackState, tracksOf, uniqueLabel, validateProgram, walk, wrap
} from '../../src/core/tree/index.js'
import { fixtureManifest as M } from './tree-fixture.js'

const ok = (r) => {
  expect(r.refused, r.refused).toBeUndefined()
  return r
}
/** Run a command, check the inverse restores the previous program exactly and the result validates. */
const run = (program, command, ...args) => {
  const r = ok(command(program, M, ...args))
  expect(r.inverse).toEqual(program)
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
    expect(f.props).toEqual({ cutoff: { t: 'num', v: 20000 }, resonance: { t: 'num', v: 0 } })
    const m = createPiece(M, 'mixer')
    expect(m.props.level).toEqual({ t: 'num', v: 1 })
    expect('orbit' in m.props).toBe(false)
    expect('duck' in m.props).toBe(false)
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
    expect(addPiece(p, M, { pieceId: 'add', patternOf: { nodeId: id, prop: 'scale' } }).refused).toMatch(/Select a Notes or Drum pattern/)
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
    p.meta.colors[t.id] = 'red'
    p.meta.pinned.push({ nodeId: t.chain.links[0].id, prop: 'level' })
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
    p = run(p, setProp, { nodeId: mixer.id, prop: 'duck', value: { t: 'track', ref: acid.id } })
    expect(findNode(p, mixer.id).node.props.duck).toEqual({ t: 'track', ref: acid.id })
    const r = ok(removePiece(p, M, { nodeId: acid.id }))
    expect(validateProgram(r.program, M)).toEqual([])
    expect('duck' in findNode(r.program, mixer.id).node.props).toBe(false)
    expect(r.inverse).toEqual(p)
    expect(findNode(r.inverse, mixer.id).node.props.duck.ref).toBe(acid.id)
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
    expect(movePiece(p, M, { nodeId: fast.id, toIndex: 2 }).refused).toMatch(/among the pieces of this stage/)
    expect(movePiece(p, M, { nodeId: fast.id, toIndex: 0 }).refused).toMatch(/already there/)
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
    p = run(p, setProp, { nodeId: f.id, prop: 'cutoff', value: { t: 'num', v: 800 } })
    expect(findNode(p, f.id).node.props.cutoff.v).toBe(800)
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
    expect(setProp(p, M, { nodeId: mixer.id, prop: 'duck', value: { t: 'track', ref: t.id } }).refused).toMatch(/duck itself/)
    expect(setProp(p, M, { nodeId: mixer.id, prop: 'duck', value: { t: 'track', ref: 'zzz' } }).refused).toMatch(/not in the project/)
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
    p = run(p, setProp, { nodeId: kick.chain.links.at(-1).id, prop: 'duck', value: { t: 'track', ref: acid.id } })
    p = run(p, duplicate, { trackId: kick.id })
    const tr = tracksOf(p)
    expect(tr.map((t) => t.label)).toEqual(['acid', 'kick', 'kick2'])
    expect(tr.map((t) => t.orbit)).toEqual([1, 2, 3])
    const [, a, b] = tr
    const idsOf = (t) => [...walk({ ...p, children: [t] })].map((f) => f.node.id).filter((i) => i !== p.id && i !== p.voice.id)
    expect(idsOf(a).filter((i) => idsOf(b).includes(i))).toEqual([])
    expect(b.chain.links.map((l) => l.piece)).toEqual(['filter', 'mixer'])
    expect(b.chain.links.at(-1).props.duck.ref).toBe(acid.id)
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
    const inner = t.chain.head.props.chains.chain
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
    const inner = tracksOf(p)[0].chain.head.props.chains.chain
    p = add(p, { pieceId: 'synth', chainId: inner.id })
    expect(tracksOf(p)[0].chain.head.props.chains.chain.links.map((l) => l.piece)).toEqual(['synth'])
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
    expect(findNode(h.program, f.id).node.props.resonance.v).toBe(0)
  })
})

describe('validateProgram', () => {
  const good = () => {
    let p = add(createProgram(), { pieceId: 'drum', displayName: 'a' })
    return add(p, { pieceId: 'drum', displayName: 'b' })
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
    p.children[1].chain.links[0].props.duck = { t: 'track', ref: 'gone' }
    expect(messages(p)).toMatch(/not a track/)
    p.children[1].chain.links[0].props.duck = { t: 'track', ref: p.children[1].id }
    expect(messages(p)).toMatch(/duck itself/)
    p.children[2].id = p.children[1].id
    expect(messages(p)).toMatch(/duplicate id/)
  })
})
