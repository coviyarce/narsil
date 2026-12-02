import { describe, expect, it } from 'vitest'
import {
  addLayer, addPiece, createHistory, createProgram, duplicate, movePiece, removePiece, setProp, setTrackState, tracksOf, validateProgram, walk, wrap
} from '../../src/core/tree/index.js'
import { deepFreeze } from '../../src/core/tree/immutable.js'
import { fixtureManifest as M, DUCK } from './tree-fixture.js'

const json = (x) => JSON.parse(JSON.stringify(x))

/** mulberry32: a small seeded PRNG so a failure reproduces from its seed. */
function prng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NAMES = ['Kick', 'kick', 'Hats', 'Bass', '808 Bass', 'Class', 'new', 'Lead_', 'S', 'Pad 2', 'Riser', 'café']
const PIECES = ['drum', 'notes', 'layer', 'synth', 'fast', 'slow', 'filter', 'echo', 'mixer', 'add', 'nope']

/** What the parser (v1) will do: put a raw node into the tree. Not a command, but history must cope with it. */
function injectRaw(program, trackId) {
  const id = `n${program.meta.nextId}`
  const raw = { type: 'raw', id, src: '.foo()' }
  const meta = { ...program.meta, nextId: program.meta.nextId + 1 }
  const children = trackId
    ? program.children.map((c) => (c.id === trackId ? { ...c, chain: { ...c.chain, links: [raw, ...c.chain.links] } } : c))
    : [...program.children, raw]
  return { program: deepFreeze({ ...program, children, meta }), inverse: program }
}

/** One random command call against the current program; most are valid, some are deliberately wrong. */
function randomCommand(rand, program) {
  const pick = (list) => list[Math.floor(rand() * list.length)]
  const tracks = tracksOf(program)
  const found = [...walk(program, M)].filter((f) => f.node.type !== 'program')
  const anyNode = found.map((f) => f.node)
  const chains = found.filter((f) => f.node.type === 'chain').map((f) => f.node)
  const piece = pick(PIECES)
  const track = tracks.length ? pick(tracks) : undefined
  const r = rand()
  // chainId adds: any chain at all (track, layer or pattern), any piece; the placement rules decide
  if (r < 0.1 && chains.length) return (p) => addPiece(p, M, { pieceId: piece, chainId: pick(chains).id })
  // a raw node appears (as the parser would make one): a top-level statement or a link on a track
  if (r < 0.14) return (p) => injectRaw(p, rand() < 0.5 ? undefined : track?.id)
  // attempts on a hidden property, on the Voice and on Master
  if (r < 0.18 && track) return (p) => setProp(p, M, { nodeId: track.chain.links.at(-1).id, prop: 'orbit', value: { t: 'num', v: 9 } })
  if (r < 0.22) return (p) => setProp(p, M, { nodeId: p.voice.id, prop: pick(['level', 'echo', 'space', 'lowcut', 'bogus']), value: { t: 'num', v: rand() } })
  if (r < 0.25) return (p) => addLayer(p, M, { containerId: pick(anyNode).id, pieceId: pick(PIECES) })
  if (r < 0.3) return (p) => addPiece(p, M, { pieceId: piece, displayName: pick(NAMES), trackId: track?.id })
  if (r < 0.4) return (p) => addPiece(p, M, { pieceId: 'add', patternOf: track ? { nodeId: track.chain.head.id, prop: 'pattern' } : undefined })
  if (r < 0.5) return (p) => removePiece(p, M, { nodeId: pick(anyNode).id })
  if (r < 0.58) return (p) => duplicate(p, M, { trackId: track?.id })
  if (r < 0.65) return (p) => wrap(p, M, { trackId: track?.id })
  if (r < 0.72) return (p) => setTrackState(p, M, { trackId: track?.id, state: pick(['on', 'mute', 'solo']) })
  if (r < 0.8) {
    const links = track ? track.chain.links : []
    const l = links.length ? pick(links) : { id: 'x' }
    return (p) => movePiece(p, M, { nodeId: l.id, toIndex: Math.floor(rand() * 3) })
  }
  if (r < 0.92 && track) {
    // a duck: any track, sometimes itself or a stale id
    const target = rand() < 0.1 ? 'stale' : pick(tracks).id
    const mixer = track.chain.links.at(-1)
    return (p) => setProp(p, M, { nodeId: mixer.id, prop: DUCK, value: { t: 'track', ref: target } })
  }
  const n = pick(anyNode)
  return (p) => setProp(p, M, { nodeId: n.id, prop: pick(['cutoff', 'level', 'factor', 'amount', 'pan']), value: { t: 'num', v: rand() * 50 } })
}

describe('random command sequences keep the invariants', () => {
  for (const seed of [1, 2, 3, 42, 2026, 99999]) {
    it(`seed ${seed}: 200 commands, validate after each, labels and orbits stable`, () => {
      const rand = prng(seed)
      const h = createHistory(createProgram(), { limit: 1000 })
      const snapshots = [h.program]
      const orbitOf = new Map() // track id -> orbit, must never change for the life of a track
      let applied = 0
      for (let i = 0; i < 200; i++) {
        const before = h.program
        const result = h.apply(randomCommand(rand, h.program))
        if (result.noop) {
          expect(result.program).toBe(before)
          continue
        }
        if (result.refused) {
          expect(typeof result.refused).toBe('string')
          expect(h.program).toBe(before)
          continue
        }
        applied++
        h.commit()
        snapshots.push(h.program)
        const problems = validateProgram(h.program, M)
        expect(problems, `seed ${seed} step ${i}`).toEqual([])
        expect(json(result.inverse)).toEqual(json(before))
        const tracks = tracksOf(h.program)
        expect(new Set(tracks.map((t) => t.label)).size).toBe(tracks.length)
        expect(new Set(tracks.map((t) => t.orbit)).size).toBe(tracks.length)
        for (const t of tracks) {
          expect(t.chain.links.filter((l) => l.type === 'piece' && M.byId(l.piece).stage === 4)).toHaveLength(1)
          if (orbitOf.has(t.id)) expect(t.orbit, `orbit of ${t.id} changed`).toBe(orbitOf.get(t.id))
          orbitOf.set(t.id, t.orbit)
        }
      }
      expect(applied).toBeGreaterThan(40) // the sequence really exercised the commands
      // Undo everything, then redo everything: the snapshots come back in order.
      for (let i = snapshots.length - 2; i >= 0; i--) {
        h.undo()
        expect(json(h.program), `undo to ${i}`).toEqual(json(snapshots[i]))
      }
      for (let i = 1; i < snapshots.length; i++) {
        h.redo()
        expect(json(h.program)).toEqual(json(snapshots[i]))
      }
    })
  }
})
