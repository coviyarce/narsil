// The store (PLAN 3.3, 3.5, 3.7, 4.5): the program tree, selection, history, autosave, pins and the rule for what
// each change does to the engine. Components bind to `store.program` (a shallowRef, replaced on every change) and
// `store.state` (reactive). The engine, the manifest and the printer are injected, so tests run on the mock engine
// and a stub printer.
//
// The speed rule (3.7) is derived by comparing the program before and after a change, not by command name, so undo,
// redo and every command follow the same rule:
//   - only live numbers differ     -> engine.setLive(nodeId, prop, v), no evaluation
//   - only the tempo differs       -> engine.setTempo(bpm)
//   - only the voice differs       -> engine.setVoice / setVoiceMode (not code)
//   - anything that prints differs -> print, then engine.evaluate(printed, playing). It never starts playback.
//   - only meta differs (pins, names) -> nothing.
// A change that only flips mute/solo is deferred to engine.atNextCycle when `nextBar` is on or the caller asks.

import { reactive, shallowRef } from 'vue'
import * as commands from '../../core/tree/index.js'
import { createHistory, createProgram, findNode, tracksOf, validateProgram } from '../../core/tree/index.js'
import { freezeInDev } from '../../core/tree/immutable.js'

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/tree').Value} Value */

export const STORAGE_KEY = 'narsil.project.v1'
const SAVE_DELAY = 500
const NOTHING = 'Nothing changed.'

/** A shallow description of every live number, the tempo, the voice and the printable skeleton of a program. */
function summarize(/** @type {Program} */ program) {
  /** @type {Map<string, number>} */
  const live = new Map()
  let tempo
  const visit = (/** @type {any} */ x, /** @type {any} */ owner) => {
    if (!x || typeof x !== 'object') return
    if (Array.isArray(x)) return x.forEach((y) => visit(y, owner))
    if (x.type === 'tempo') tempo = x.bpm
    if (x.props && typeof x.props === 'object') {
      for (const [k, v] of Object.entries(x.props)) if (v && v.t === 'live') live.set(`${x.id}\u0000${k}`, v.v)
      owner = x
    }
    if (x.type === 'literal' && x.value?.t === 'live') live.set(`${x.id}\u0000value`, x.value.v)
    for (const [k, v] of Object.entries(x)) if (k !== 'meta' && k !== 'voice') visit(v, owner)
  }
  visit(program, null)

  // The skeleton: what the printer sees. Live `v` and the tempo are erased; so are the voice and meta.
  const skeleton = (/** @type {boolean} */ withState) =>
    JSON.stringify(program.children, (k, v) => {
      if (v && typeof v === 'object' && v.t === 'live') return { ...v, v: 0 }
      if (v && typeof v === 'object' && v.type === 'tempo') return { type: 'tempo', id: v.id }
      if (k === 'state' && !withState) return undefined
      return v
    })
  return { live, tempo, voice: program.voice, skeleton: skeleton(true), skeletonNoState: skeleton(false) }
}

/** What has to happen to the engine to go from one program to another. */
export function diffEffects(/** @type {Program} */ prev, /** @type {Program} */ next) {
  if (prev === next) return { live: [], tempo: undefined, voice: [], evaluate: false, stateOnly: false }
  const a = summarize(prev)
  const b = summarize(next)
  /** @type {{ nodeId: string, prop: string, value: number }[]} */
  const live = []
  for (const [key, value] of b.live) {
    if (a.live.get(key) !== value && a.live.has(key)) {
      const [nodeId, prop] = key.split('\u0000')
      live.push({ nodeId, prop, value })
    }
  }
  const voice = []
  if (a.voice !== b.voice) {
    if (a.voice.mode !== b.voice.mode) voice.push({ mode: b.voice.mode })
    for (const [k, v] of Object.entries(b.voice.props ?? {})) {
      if (/** @type {any} */ (v)?.v !== /** @type {any} */ (a.voice.props?.[k])?.v) voice.push({ prop: k, value: /** @type {any} */ (v).v })
    }
  }
  const evaluate = a.skeleton !== b.skeleton
  return {
    live: evaluate ? [] : live, // a printed change re-evaluates with the current values; no separate slider write
    tempo: a.tempo !== b.tempo && b.tempo !== undefined ? b.tempo : undefined,
    voice,
    evaluate,
    stateOnly: evaluate && a.skeletonNoState === b.skeletonNoState
  }
}

const sameRef = (a, b) => a.nodeId === b.nodeId && a.prop === b.prop

/**
 * @param {{
 *   engine: import('../../contracts/engine').Engine,
 *   manifest: import('../../contracts/manifest').Manifest,
 *   print: import('../../contracts/tree').Print,
 *   storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
 *   template?: () => Program,
 *   storageKey?: string,
 *   autoload?: boolean,
 *   riserPiece?: string
 * }} options
 */
export function createStore({ engine, manifest, print, storage, template = createProgram, storageKey = STORAGE_KEY, autoload = true, riserPiece = 'noise' }) {
  if (storage === undefined) storage = typeof localStorage === 'undefined' ? null : localStorage

  const program = shallowRef(/** @type {Program} */ (freezeInDev(template())))
  const state = reactive({
    selection: /** @type {{ nodeId: string | null, prop: string | null }} */ ({ nodeId: null, prop: null }),
    playing: false,
    nextBar: false,
    /** Evaluation errors by node id; the key '' holds one that names no node. */
    errors: /** @type {Record<string, string>} */ ({}),
    canUndo: false,
    canRedo: false,
    dragging: false
  })

  let history = createHistory(program.value)
  /** Tracks muted by Kill kick or by hand since the last drop (ids). */
  const mutedSinceDrop = new Set()
  let saveTimer = null
  let evalScheduled = false
  /** @type {Promise<unknown>} resolves when every evaluation started so far has finished */
  let pending = Promise.resolve()

  const isRiser = (/** @type {any} */ t) => t.label === 'riser' || (program.value.meta.tags[t.id] ?? []).includes('riser')

  // ------------------------------------------------------------------ engine effects

  function evaluateNow() {
    const printed = print(program.value, 'display')
    const p = Promise.resolve(engine.evaluate(printed, engine.playing)).then(
      (res) => {
        state.errors = {}
        if (res && res.ok === false) state.errors[res.error?.nodeId ?? ''] = res.error?.message ?? 'The code did not run.'
        return res
      },
      (e) => {
        state.errors = { '': String(e?.message ?? e) }
      }
    )
    pending = pending.then(() => p)
    return p
  }

  /** Perform the engine side of one change. Deferred changes run at the next cycle against the latest program. */
  function applyEffects(effects, defer) {
    const run = () => {
      evalScheduled = false
      if (effects.evaluate) evaluateNow()
      else for (const l of effects.live) engine.setLive(l.nodeId, l.prop, l.value)
    }
    if (effects.tempo !== undefined) engine.setTempo(effects.tempo)
    for (const v of effects.voice) {
      if (v.mode !== undefined) engine.setVoiceMode(v.mode)
      else engine.setVoice(v.prop, v.value)
    }
    if (!effects.evaluate && !effects.live.length) return
    if (!defer) return run()
    if (effects.evaluate) {
      if (evalScheduled) return // one evaluation at the bar prints whatever the program is by then
      evalScheduled = true
    }
    engine.atNextCycle(run)
  }

  // ------------------------------------------------------------------ bookkeeping after a change

  function afterChange(/** @type {Program} */ prev, /** @type {Program} */ next) {
    program.value = next
    state.canUndo = history.canUndo
    state.canRedo = history.canRedo
    // Which tracks were muted by hand (or by Kill kick) since the last drop.
    const before = new Map(tracksOf(prev).map((t) => [t.id, t.state]))
    const alive = new Set()
    for (const t of tracksOf(next)) {
      alive.add(t.id)
      if (isRiser(t)) continue
      const was = before.get(t.id)
      if (t.state === 'mute' && was !== undefined && was !== 'mute') mutedSinceDrop.add(t.id)
      else if (t.state !== 'mute') mutedSinceDrop.delete(t.id)
    }
    for (const id of [...mutedSinceDrop]) if (!alive.has(id)) mutedSinceDrop.delete(id)
    const sel = state.selection
    if (sel.nodeId && !findNode(next, sel.nodeId, manifest)) {
      sel.nodeId = null
      sel.prop = null
    }
    scheduleSave()
  }

  /**
   * Run one history step made of one or more tree commands. A refusal changes nothing. A step that nothing changed
   * is skipped inside a batch and refused when it is the only one.
   * @param {(Program) => any} command
   */
  function applyCommand(command, { coalesce = false, atNextBar = false } = {}) {
    const prev = program.value
    const result = history.apply(command)
    if (result.refused) return { refused: result.refused }
    if (result.noop) return { program: prev, noop: true }
    if (result.coalesceKey && !coalesce && !state.dragging) history.commit()
    const next = result.program
    afterChange(prev, next)
    const effects = diffEffects(prev, next)
    const defer = atNextBar || (state.nextBar && effects.stateOnly)
    applyEffects(effects, defer)
    return { program: next, effects, done: pending }
  }

  /** @param {[string, any][]} steps tree commands by name, run one after the other as one undo step */
  function batch(steps, opts = {}) {
    return applyCommand((p) => {
      let cur = p
      let changed = false
      for (const entry of steps) {
        const [name, args] = typeof entry === 'function' ? [entry, undefined] : entry
        const r = typeof name === 'function' ? name(cur, manifest, args) : commands[name](cur, manifest, args)
        if (r.refused) {
          if (r.refused === NOTHING) continue
          return r
        }
        if (r.noop) continue
        cur = r.program
        changed = true
      }
      return changed ? { program: cur, inverse: p } : { refused: NOTHING }
    }, opts)
  }

  // ------------------------------------------------------------------ the public commands

  /**
   * Run a tree command by name (or a (program, manifest, args) function).
   * @param {string | Function} command e.g. 'setProp', 'addPiece', 'setTrackState'
   * @param {any} [args]
   * @param {{ coalesce?: boolean, atNextBar?: boolean }} [opts]
   */
  function dispatch(command, args, opts = {}) {
    const fn = typeof command === 'function' ? command : commands[command]
    if (typeof fn !== 'function') return { refused: `There is no command called '${String(command)}'.` }
    return applyCommand((p) => fn(p, manifest, args), opts)
  }

  const setProp = (nodeId, prop, value, opts) => dispatch('setProp', { nodeId, prop, value }, opts)
  const setTrackState = (trackId, trackState, opts) => dispatch('setTrackState', { trackId, state: trackState }, opts)

  function beginDrag() {
    state.dragging = true
  }
  function commit() {
    history.commit()
    state.canUndo = history.canUndo
    state.canRedo = history.canRedo
    scheduleSave()
  }
  function endDrag() {
    state.dragging = false
    commit()
  }

  function step(/** @type {'undo' | 'redo'} */ which) {
    const prev = program.value
    const next = history[which]()
    if (!next) return { refused: which === 'undo' ? 'Nothing to undo.' : 'Nothing to redo.' }
    state.dragging = false
    afterChange(prev, next)
    const effects = diffEffects(prev, next)
    applyEffects(effects, state.nextBar && effects.stateOnly)
    return { program: next, effects, done: pending }
  }

  function select(nodeId, prop = null) {
    state.selection.nodeId = nodeId ?? null
    state.selection.prop = nodeId ? prop ?? null : null
  }

  /** Pins live in program.meta.pinned, so they are saved with the project and can be undone. */
  function setPins(/** @type {(pins: any[]) => any[] | null} */ edit) {
    return applyCommand((p) => {
      const pinned = edit(p.meta.pinned)
      if (!pinned) return { refused: NOTHING }
      return { program: freezeInDev({ ...p, meta: { ...p.meta, pinned } }), inverse: p }
    })
  }
  const pin = (nodeId, prop) =>
    findNode(program.value, nodeId, manifest)
      ? setPins((pins) => (pins.some((x) => sameRef(x, { nodeId, prop })) ? null : [...pins, { nodeId, prop }]))
      : { refused: 'That piece is not in the project.' }
  const unpin = (nodeId, prop) => setPins((pins) => (pins.some((x) => sameRef(x, { nodeId, prop })) ? pins.filter((x) => !sameRef(x, { nodeId, prop })) : null))
  const isPinned = (nodeId, prop) => program.value.meta.pinned.some((x) => sameRef(x, { nodeId, prop }))

  // ------------------------------------------------------------------ transport

  async function play() {
    if (!engine.booted) await engine.boot()
    await evaluateNow() // the engine plays what was last evaluated; make that the current program
    await engine.play()
    state.playing = engine.playing
  }
  function stop() {
    engine.stop()
    state.playing = engine.playing
  }
  const setNextBar = (on) => {
    state.nextBar = !!on
  }

  // ------------------------------------------------------------------ autosave and load

  function save() {
    clearTimeout(saveTimer)
    saveTimer = null
    if (!storage) return false
    try {
      storage.setItem(storageKey, JSON.stringify(program.value))
      return true
    } catch {
      return false // storage full or blocked: the project stays in memory
    }
  }
  function scheduleSave() {
    if (!storage) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(save, SAVE_DELAY)
  }

  /** Restore the saved project when it parses and validates; otherwise start from the template. */
  function load() {
    let restored = null
    let problem = null
    try {
      const raw = storage?.getItem(storageKey)
      if (raw) {
        const parsed = JSON.parse(raw)
        const problems = validateProgram(parsed, manifest)
        if (problems.length) problem = problems[0].message
        else restored = parsed
      }
    } catch (e) {
      problem = String(e?.message ?? e)
    }
    const next = freezeInDev(restored ?? template())
    history = createHistory(next)
    program.value = next
    state.selection.nodeId = null
    state.selection.prop = null
    state.errors = {}
    state.canUndo = state.canRedo = false
    mutedSinceDrop.clear()
    return { restored: !!restored, problem }
  }
  if (autoload && storage) load()

  function dispose() {
    clearTimeout(saveTimer)
    saveTimer = null
  }

  // ------------------------------------------------------------------ Perform (4.5)

  const tagged = (tag) => tracksOf(program.value).filter((t) => (program.value.meta.tags[t.id] ?? []).includes(tag))
  const master = () => /** @type {any} */ (program.value.children.find((s) => s.type === 'master'))

  /** Mute every track tagged kick, at the next bar. */
  function killKick() {
    const kicks = tagged('kick').filter((t) => t.state !== 'mute')
    if (!kicks.length) return { refused: 'There is no kick playing to cut.' }
    return batch(kicks.map((t) => ['setTrackState', { trackId: t.id, state: 'mute' }]), { atNextBar: true })
  }

  /** Build: bring the riser in (adding it when the project has none) or take it out, at the next bar. */
  function riser(on) {
    const want = on ? 'on' : 'mute'
    const existing = tracksOf(program.value).find(isRiser)
    if (existing) return batch([['setTrackState', { trackId: existing.id, state: want }]], { atNextBar: true })
    if (!on) return { refused: NOTHING }
    if (!manifest.byId(riserPiece)) return { refused: 'This project has no riser track and the palette cannot make one.' }
    return batch(
      [
        ['addPiece', { pieceId: riserPiece, displayName: 'Riser' }],
        (p) => {
          const t = tracksOf(p).find((x) => x.label === 'riser')
          if (!t) return { refused: 'The riser track could not be made.' }
          const tags = { ...p.meta.tags, [t.id]: [...(p.meta.tags[t.id] ?? []), 'riser'] }
          return { program: freezeInDev({ ...p, meta: { ...p.meta, tags } }), inverse: p }
        }
      ],
      { atNextBar: true }
    )
  }

  /** DROP: unmute what was muted since the last drop, DJ filter back to 0.5, riser off, all at the next bar. */
  function drop() {
    const p = program.value
    /** @type {any[]} */
    const steps = []
    for (const t of tracksOf(p)) {
      if (isRiser(t)) {
        if (t.state !== 'mute') steps.push(['setTrackState', { trackId: t.id, state: 'mute' }])
      } else if (mutedSinceDrop.has(t.id) && t.state === 'mute') steps.push(['setTrackState', { trackId: t.id, state: 'on' }])
    }
    const m = master()
    const djf = m?.props?.djf
    if (m && djf && djf.v !== 0.5) {
      const value = djf.t === 'live' ? { ...djf, v: 0.5 } : { t: 'num', v: 0.5 }
      steps.push(['setProp', { nodeId: m.id, prop: 'djf', value }])
    }
    const result = batch(steps, { atNextBar: true })
    if (!result.refused) mutedSinceDrop.clear()
    return result
  }

  return {
    program,
    state,
    manifest,
    engine,
    dispatch,
    batch,
    setProp,
    setTrackState,
    beginDrag,
    endDrag,
    commit,
    undo: () => step('undo'),
    redo: () => step('redo'),
    select,
    pin,
    unpin,
    isPinned,
    play,
    stop,
    setNextBar,
    save,
    load,
    dispose,
    killKick,
    riser,
    drop,
    /** Resolves when every evaluation started so far has finished (tests, and the UI after a structural change). */
    settled: () => pending
  }
}
