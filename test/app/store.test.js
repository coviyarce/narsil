import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore, STORAGE_KEY } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import { addPiece, createProgram, findNode, tracksOf } from '../../src/core/tree/index.js'
import { fixtureManifest as M } from '../core/tree-fixture.js'

// A stub printer: one line per track (prefix, label, live values), enough to see what changes the code.
function print(program, mode) {
  if (!program || program.type !== 'program' || mode !== 'display') throw new Error(`print called with (${program?.type}, ${mode})`)
  const lines = []
  const val = (v) => (v && v.t === 'live' ? `slider(${v.v})` : JSON.stringify(v))
  for (const t of tracksOf(program)) {
    const prefix = t.state === 'mute' ? '_' : t.state === 'solo' ? 'S' : ''
    const links = t.chain.links.map((l) => l.piece + ':' + Object.values(l.props ?? {}).map(val).join(',')).join('.')
    lines.push(`${prefix}${t.label}: ${t.chain.head.piece ?? 'raw'}.${links}`)
  }
  const m = program.children.find((s) => s.type === 'master')
  if (m) lines.push(`all(djf(${val(m.props.djf)}))`)
  return { code: lines.join('\n'), spans: [] }
}

/** Kick (tagged), Acid with a live Filter cutoff, Riser (muted, tagged), Master with a live djf. */
function template() {
  let p = createProgram()
  const add = (req) => {
    const r = addPiece(p, M, req)
    expect(r.refused).toBeUndefined()
    p = r.program
  }
  add({ pieceId: 'drum', displayName: 'Kick' })
  add({ pieceId: 'notes', displayName: 'Acid' })
  add({ pieceId: 'filter', trackId: tracksOf(p)[1].id })
  add({ pieceId: 'drum', displayName: 'Riser' })
  const [kick, acid, riser] = tracksOf(p)
  const masterId = `n${p.meta.nextId}`
  p = structuredClone(p)
  p.children.find((c) => c.id === acid.id).chain.links.find((l) => l.piece === 'filter').props.cutoff = { t: 'live', v: 800, min: 20, max: 20000 }
  p.children.find((c) => c.id === riser.id).state = 'mute'
  p.children.push({ type: 'master', id: masterId, props: { djf: { t: 'live', v: 0.8, min: 0, max: 1 } } })
  p.meta.nextId += 1
  p.meta.tags = { [kick.id]: ['kick'], [riser.id]: ['riser'] }
  return p
}
const ID = (() => {
  const t = template()
  const [kick, acid, riser] = tracksOf(t)
  return { kick: kick.id, acid: acid.id, riser: riser.id, cutoff: acid.chain.links.find((l) => l.piece === 'filter').id, master: t.children.at(-1).id }
})()

let engine, storage, store
const mem = () => {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), data }
}
const make = (opts = {}) => createStore({ engine, manifest: M, print, storage, template, ...opts })
const live = (v) => ({ t: 'live', v, min: 20, max: 20000 })
const cutoffOf = () => findNode(store.program.value, ID.cutoff, M).node.props.cutoff.v
const stateOf = (id) => tracksOf(store.program.value).find((t) => t.id === id).state

beforeEach(() => {
  vi.useFakeTimers()
  engine = createMockEngine()
  storage = mem()
  store = make()
})
afterEach(() => {
  store.dispose()
  vi.useRealTimers()
})

describe('the three speeds', () => {
  it('a live number goes to setLive and never evaluates', () => {
    const r = store.setProp(ID.cutoff, 'cutoff', live(1200))
    expect(r.refused).toBeUndefined()
    expect(engine.calls.setLive).toEqual([{ nodeId: ID.cutoff, prop: 'cutoff', value: 1200 }])
    expect(engine.calls.evaluate).toHaveLength(0)
    expect(engine.calls.setTempo).toHaveLength(0)
  })

  it('the Master DJ filter is a live number too', () => {
    store.setProp(ID.master, 'djf', { t: 'live', v: 0.3, min: 0, max: 1 })
    expect(engine.calls.setLive).toEqual([{ nodeId: ID.master, prop: 'djf', value: 0.3 }])
    expect(engine.calls.evaluate).toHaveLength(0)
  })

  it('tempo goes to setTempo without evaluating', () => {
    const tempo = store.program.value.children[0]
    store.setProp(tempo.id, 'bpm', { t: 'num', v: 140 })
    expect(engine.calls.setTempo).toEqual([{ bpm: 140 }])
    expect(engine.calls.evaluate).toHaveLength(0)
    expect(engine.calls.setLive).toHaveLength(0)
  })

  it('a structure change prints and evaluates with the playing flag', async () => {
    store.dispatch('addPiece', { pieceId: 'drum', displayName: 'Hats' })
    expect(engine.calls.evaluate).toHaveLength(1)
    expect(engine.calls.evaluate[0].code).toContain('hats:')
    expect(engine.calls.evaluate[0].isPlaying).toBe(false)
    expect(engine.calls.setLive).toHaveLength(0)
    await engine.play()
    store.setTrackState(ID.kick, 'solo')
    expect(engine.calls.evaluate[1].isPlaying).toBe(true)
  })

  it('a non-live number is a structure change', () => {
    store.setProp(ID.cutoff, 'resonance', { t: 'num', v: 4 })
    expect(engine.calls.evaluate).toHaveLength(1)
    expect(engine.calls.setLive).toHaveLength(0)
  })

  it('evaluate never starts playback', async () => {
    store.setTrackState(ID.kick, 'mute')
    await store.settled()
    expect(engine.calls.play).toHaveLength(0)
    expect(engine.playing).toBe(false)
    expect(store.state.playing).toBe(false)
  })

  it('play evaluates the current program, then plays', async () => {
    await store.play()
    expect(engine.calls.evaluate).toHaveLength(1)
    expect(engine.calls.play).toHaveLength(1)
    expect(store.state.playing).toBe(true)
    store.stop()
    expect(store.state.playing).toBe(false)
  })

  it('the voice drives the engine, not the code', () => {
    const voice = store.program.value.voice
    store.setProp(voice.id, 'level', { t: 'num', v: 0.4 })
    store.setProp(voice.id, 'mode', { t: 'name', v: 'wet' })
    expect(engine.calls.setVoice).toEqual([{ prop: 'level', value: 0.4 }])
    expect(engine.calls.setVoiceMode).toEqual([{ mode: 'wet' }])
    expect(engine.calls.evaluate).toHaveLength(0)
  })

  it('an evaluation error is kept per node and cleared by the next good one', async () => {
    engine.evaluate = async () => ({ ok: false, error: { message: 'boom', nodeId: ID.acid } })
    store.setTrackState(ID.kick, 'mute')
    await store.settled()
    expect(store.state.errors[ID.acid]).toBe('boom')
    engine.evaluate = async () => ({ ok: true })
    store.setTrackState(ID.kick, 'on')
    await store.settled()
    expect(store.state.errors).toEqual({})
  })
})

describe('refusals', () => {
  it('leave program, history, engine and autosave untouched', () => {
    const before = store.program.value
    const r = store.dispatch('removePiece', { nodeId: 'nope' })
    expect(r.refused).toMatch(/not in the project/)
    expect(store.program.value).toBe(before)
    expect(store.state.canUndo).toBe(false)
    expect(store.undo().refused).toBeTruthy()
    expect(engine.calls.evaluate).toHaveLength(0)
    vi.advanceTimersByTime(1000)
    expect(storage.data.size).toBe(0)
    expect(store.dispatch('nonsense').refused).toMatch(/no command/)
  })
})

describe('history', () => {
  it('a drag is one undo step', () => {
    store.beginDrag()
    for (const v of [900, 1000, 1100, 1300]) store.setProp(ID.cutoff, 'cutoff', live(v), { coalesce: true })
    store.endDrag()
    expect(engine.calls.setLive.map((c) => c.value)).toEqual([900, 1000, 1100, 1300])
    store.undo()
    expect(cutoffOf()).toBe(800)
    expect(store.state.canUndo).toBe(false)
    store.redo()
    expect(cutoffOf()).toBe(1300)
  })

  it('coalesce plus commit() works without beginDrag, and separate edits are separate steps', () => {
    store.setProp(ID.cutoff, 'cutoff', live(900), { coalesce: true })
    store.setProp(ID.cutoff, 'cutoff', live(950), { coalesce: true })
    store.commit()
    store.setProp(ID.cutoff, 'cutoff', live(1000)) // a click, not a drag
    store.setProp(ID.cutoff, 'cutoff', live(1100))
    store.undo()
    expect(cutoffOf()).toBe(1000)
    store.undo()
    expect(cutoffOf()).toBe(950)
    store.undo()
    expect(cutoffOf()).toBe(800)
  })

  it('undo and redo re-evaluate only when the code changed, else write live values', () => {
    store.setTrackState(ID.kick, 'mute')
    expect(engine.calls.evaluate).toHaveLength(1)
    store.undo()
    expect(engine.calls.evaluate).toHaveLength(2)
    expect(engine.calls.evaluate[1].code).not.toContain('_kick')
    store.redo()
    expect(engine.calls.evaluate).toHaveLength(3)

    store.setProp(ID.cutoff, 'cutoff', live(2000))
    store.commit()
    engine.calls.setLive.length = 0
    store.undo()
    expect(engine.calls.setLive).toEqual([{ nodeId: ID.cutoff, prop: 'cutoff', value: 800 }])
    expect(engine.calls.evaluate).toHaveLength(3)
    store.redo()
    expect(engine.calls.setLive.at(-1).value).toBe(2000)
  })

  it('undoing a tempo change calls setTempo', () => {
    const tempo = store.program.value.children[0]
    store.setProp(tempo.id, 'bpm', { t: 'num', v: 150 })
    store.undo()
    expect(engine.calls.setTempo.at(-1)).toEqual({ bpm: tempo.bpm })
  })

  it('clears a selection whose node is gone', () => {
    store.select(ID.kick)
    expect(store.state.selection.nodeId).toBe(ID.kick)
    store.dispatch('removePiece', { nodeId: ID.kick })
    expect(store.state.selection).toEqual({ nodeId: null, prop: null })
    store.select(ID.acid, 'cutoff')
    expect(store.state.selection).toEqual({ nodeId: ID.acid, prop: 'cutoff' })
  })
})

describe('pins', () => {
  it('pin and unpin live in program.meta.pinned, undoable, with no engine traffic', () => {
    expect(store.pin(ID.cutoff, 'cutoff').refused).toBeUndefined()
    expect(store.program.value.meta.pinned).toEqual([{ nodeId: ID.cutoff, prop: 'cutoff' }])
    expect(store.isPinned(ID.cutoff, 'cutoff')).toBe(true)
    expect(store.pin(ID.cutoff, 'cutoff').refused).toBeTruthy()
    expect(store.pin('nope', 'x').refused).toBeTruthy()
    store.unpin(ID.cutoff, 'cutoff')
    expect(store.program.value.meta.pinned).toEqual([])
    store.undo()
    expect(store.isPinned(ID.cutoff, 'cutoff')).toBe(true)
    expect(engine.calls.evaluate).toHaveLength(0)
    expect(engine.calls.setLive).toHaveLength(0)
  })

  it('persist through autosave and load', () => {
    store.pin(ID.cutoff, 'cutoff')
    vi.advanceTimersByTime(500)
    const again = make()
    expect(again.program.value.meta.pinned).toEqual([{ nodeId: ID.cutoff, prop: 'cutoff' }])
    again.dispose()
  })
})

describe('autosave and load', () => {
  it('debounces 500 ms into narsil.project.v1', () => {
    expect(STORAGE_KEY).toBe('narsil.project.v1')
    store.setTrackState(ID.kick, 'mute')
    vi.advanceTimersByTime(400)
    store.setTrackState(ID.kick, 'on')
    vi.advanceTimersByTime(400)
    expect(storage.data.has(STORAGE_KEY)).toBe(false)
    vi.advanceTimersByTime(100)
    expect(JSON.parse(storage.data.get(STORAGE_KEY)).type).toBe('program')
  })

  it('round-trips the program and its history starts fresh', () => {
    store.setTrackState(ID.kick, 'mute')
    store.setProp(ID.cutoff, 'cutoff', live(1500))
    vi.advanceTimersByTime(500)
    const again = make()
    expect(JSON.parse(JSON.stringify(again.program.value))).toEqual(JSON.parse(JSON.stringify(store.program.value)))
    expect(again.state.canUndo).toBe(false)
    again.dispose()
  })

  it('falls back to the template on corrupted or invalid storage', () => {
    const bad = ['{not json', 'null', JSON.stringify({ type: 'program', children: [] }), JSON.stringify({ ...template(), meta: { nextId: 1 } }), JSON.stringify({ ...template(), meta: { nextId: 99 } }), JSON.stringify({ ...template(), meta: { ...template().meta, pinned: 'x' } })]
    for (const raw of bad) {
      storage.setItem(STORAGE_KEY, raw)
      const s = make()
      expect(tracksOf(s.program.value).map((t) => t.label)).toEqual(['kick', 'acid', 'riser'])
      expect(s.load().restored).toBe(false)
      s.dispose()
    }
  })

  it('survives a storage that throws', () => {
    const s = make({ storage: { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') } } })
    s.setTrackState(ID.kick, 'mute')
    expect(() => vi.advanceTimersByTime(600)).not.toThrow()
    s.dispose()
  })
})

describe('next bar', () => {
  beforeEach(() => engine.play())

  it('mute with nextBar on updates the tree now and evaluates at the next cycle', () => {
    const queue = []
    engine.atNextCycle = (fn) => queue.push(fn)
    store.setNextBar(true)
    store.setTrackState(ID.kick, 'mute')
    expect(stateOf(ID.kick)).toBe('mute')
    expect(engine.calls.evaluate).toHaveLength(0)
    expect(queue).toHaveLength(1)
    store.setTrackState(ID.acid, 'mute') // a second change before the bar shares the one evaluation
    expect(queue).toHaveLength(1)
    queue[0]()
    expect(engine.calls.evaluate).toHaveLength(1)
    expect(engine.calls.evaluate[0].code).toContain('_kick')
    expect(engine.calls.evaluate[0].code).toContain('_acid')
  })

  it('{ atNextBar: true } works with the toggle off; structure changes stay immediate', async () => {
    store.setTrackState(ID.kick, 'mute', { atNextBar: true })
    expect(engine.calls.evaluate).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(engine.calls.evaluate).toHaveLength(1)
    store.setNextBar(true)
    store.dispatch('addPiece', { pieceId: 'drum', displayName: 'Hats' })
    expect(engine.calls.evaluate).toHaveLength(2)
  })
})

describe('Perform', () => {
  beforeEach(() => engine.play())

  it('killKick mutes tracks tagged kick at the next bar, as one undo step', async () => {
    const r = store.killKick()
    expect(r.refused).toBeUndefined()
    expect(stateOf(ID.kick)).toBe('mute')
    expect(engine.calls.evaluate).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(engine.calls.evaluate).toHaveLength(1)
    expect(engine.calls.evaluate[0].code).toContain('_kick')
    expect(store.killKick().refused).toBeTruthy()
    store.undo()
    expect(stateOf(ID.kick)).toBe('on')
    expect(store.state.canUndo).toBe(false)
  })

  it('riser(on) unmutes and riser(off) mutes the riser at the next bar', async () => {
    store.riser(true)
    expect(stateOf(ID.riser)).toBe('on')
    await vi.advanceTimersByTimeAsync(1)
    expect(engine.calls.evaluate.at(-1).code).not.toContain('_riser')
    store.riser(false)
    expect(stateOf(ID.riser)).toBe('mute')
    await vi.advanceTimersByTimeAsync(1)
    expect(engine.calls.evaluate.at(-1).code).toContain('_riser')
  })

  it('riser(on) without a riser track needs makeRiser, and canRiser says so', () => {
    const empty = () => createProgram()
    const none = make({ template: empty, storage: null })
    expect(none.canRiser.value).toBe(false)
    expect(none.riser(true).refused).toBe('No riser in this project')
    expect(store.canRiser.value).toBe(true)

    const makeRiser = (p) => {
      const r = addPiece(p, M, { pieceId: 'drum', displayName: 'Riser' })
      return { program: { ...r.program, meta: { ...r.program.meta, tags: { [tracksOf(r.program).at(-1).id]: ['riser'] } } } }
    }
    const s = make({ template: empty, storage: null, makeRiser })
    expect(s.canRiser.value).toBe(true)
    expect(s.riser(true).refused).toBeUndefined()
    expect(tracksOf(s.program.value).map((t) => t.label)).toEqual(['riser'])
    s.dispose()
  })

  it('drop unmutes what was muted since the last drop, resets the DJ filter and turns the riser off', async () => {
    store.riser(true)
    store.killKick()
    store.setTrackState(ID.acid, 'mute') // by hand
    store.setProp(ID.master, 'djf', { t: 'live', v: 0.9, min: 0, max: 1 })
    store.commit()
    await vi.advanceTimersByTimeAsync(1)
    engine.calls.evaluate.length = 0
    engine.calls.setLive.length = 0

    const r = store.drop()
    expect(r.refused).toBeUndefined()
    expect(engine.calls.evaluate).toHaveLength(0) // waits for the bar
    await vi.advanceTimersByTimeAsync(1)
    expect(stateOf(ID.kick)).toBe('on')
    expect(stateOf(ID.acid)).toBe('on')
    expect(stateOf(ID.riser)).toBe('mute')
    expect(findNode(store.program.value, ID.master, M).node.props.djf.v).toBe(0.5)
    expect(engine.calls.evaluate).toHaveLength(1)
    expect(engine.calls.evaluate[0].code).toContain('djf(slider(0.5))')

    expect(store.drop().refused).toBeTruthy() // nothing left to do
    store.undo() // one step brings it all back
    expect(stateOf(ID.kick)).toBe('mute')
    expect(stateOf(ID.acid)).toBe('mute')
    expect(findNode(store.program.value, ID.master, M).node.props.djf.v).toBe(0.9)
  })

  it('drop with only a DJ filter change is a live write at the bar', async () => {
    store.setProp(ID.master, 'djf', { t: 'live', v: 0.1, min: 0, max: 1 })
    engine.calls.setLive.length = 0
    store.drop()
    expect(engine.calls.setLive).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(engine.calls.setLive).toEqual([{ nodeId: ID.master, prop: 'djf', value: 0.5 }])
    expect(engine.calls.evaluate).toHaveLength(0)
  })

  it('tracks unmuted by hand are not unmuted again by drop', async () => {
    store.setTrackState(ID.acid, 'mute')
    store.setTrackState(ID.acid, 'on')
    store.setTrackState(ID.kick, 'mute')
    store.drop()
    await vi.advanceTimersByTimeAsync(1)
    expect(stateOf(ID.kick)).toBe('on')
    expect(stateOf(ID.acid)).toBe('on')
  })
})

describe('review fixes', () => {
  it('load drops pins and tags that point at missing nodes', () => {
    const t = structuredClone(template())
    t.meta.pinned = [{ nodeId: ID.cutoff, prop: 'cutoff' }, { nodeId: 'n999', prop: 'x' }]
    t.meta.tags.n999 = ['kick']
    storage.setItem(STORAGE_KEY, JSON.stringify(t))
    const s = make()
    expect(s.program.value.meta.pinned).toEqual([{ nodeId: ID.cutoff, prop: 'cutoff' }])
    expect(s.program.value.meta.tags.n999).toBeUndefined()
    s.dispose()
  })

  it('a command that throws is refused and leaves program and history alone', () => {
    const before = store.program.value
    const r = store.dispatch(() => { throw new Error('boom') })
    expect(r.refused).toBe('boom')
    expect(store.program.value).toBe(before)
    expect(store.state.canUndo).toBe(false)
  })

  it('while a bar is pending a structure change joins it, and live writes use the current value', async () => {
    await engine.play()
    store.setNextBar(true)
    store.setTrackState(ID.kick, 'mute')
    store.dispatch('addPiece', { pieceId: 'drum', displayName: 'Hats' })
    expect(engine.calls.evaluate).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(engine.calls.evaluate).toHaveLength(1)
    expect(engine.calls.evaluate[0].code).toContain('hats:')

    store.setProp(ID.cutoff, 'cutoff', live(1000)) // not deferred: not a state change
    store.setTrackState(ID.acid, 'mute') // starts a bar
    store.setProp(ID.cutoff, 'cutoff', live(1100)) // joins the bar
    expect(engine.calls.setLive.map((c) => c.value)).toEqual([1000])
    await vi.advanceTimersByTimeAsync(1)
    expect(engine.calls.evaluate).toHaveLength(2)
    expect(engine.calls.evaluate[1].code).toContain('slider(1100)')
  })

  it('never defers while stopped', () => {
    store.setNextBar(true)
    store.setTrackState(ID.kick, 'mute')
    expect(engine.calls.evaluate).toHaveLength(1)
    store.killKick()
    store.drop()
    expect(engine.calls.evaluate).toHaveLength(2)
  })

  it('re-evaluates after the pending evaluation when setLive returns false', async () => {
    engine.setLive = () => false
    store.setProp(ID.cutoff, 'cutoff', live(1200))
    await store.settled()
    await vi.advanceTimersByTimeAsync(1)
    await store.settled()
    expect(engine.calls.evaluate).toHaveLength(1)
    expect(engine.calls.evaluate[0].code).toContain('slider(1200)')
  })

  it('dispose saves a pending change and cancels deferred runs; hiding the page saves', async () => {
    await engine.play()
    store.setTrackState(ID.kick, 'mute', { atNextBar: true })
    store.dispose()
    expect(storage.data.has(STORAGE_KEY)).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(engine.calls.evaluate).toHaveLength(0)

    const s = make()
    s.setTrackState(ID.acid, 'mute')
    storage.data.delete(STORAGE_KEY)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    expect(storage.data.has(STORAGE_KEY)).toBe(true)
    s.dispose()
  })

  it('load pushes the voice and, when booted, the tempo to the engine', async () => {
    const t = structuredClone(template())
    t.voice = { ...t.voice, mode: 'wet', props: { level: { t: 'num', v: 0.6 } } }
    storage.setItem(STORAGE_KEY, JSON.stringify(t))
    await engine.boot()
    const s = make()
    expect(engine.calls.setVoiceMode).toEqual([{ mode: 'wet' }])
    expect(engine.calls.setVoice).toEqual([{ prop: 'level', value: 0.6 }])
    expect(engine.calls.setTempo).toHaveLength(1)
    s.dispose()
  })

  it('key order alone does not cause an evaluation', () => {
    const p = store.program.value
    const reordered = structuredClone(p)
    reordered.children = reordered.children.map((c) => Object.fromEntries(Object.entries(c).reverse()))
    const r = store.dispatch(() => ({ program: reordered, inverse: p }))
    expect(r.refused).toBeUndefined()
    expect(engine.calls.evaluate).toHaveLength(0)
  })
})
