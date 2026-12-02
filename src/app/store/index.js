// The store (PLAN 3.3, 3.5, 3.7, 4.5): the program tree, selection, history, autosave, pins and the rule for what
// each change does to the engine. Components bind to `store.program` (a shallowRef, replaced on every change) and
// `store.state` (reactive). The engine, the manifest and the printer are injected, so tests run on the mock engine
// and a stub printer. The composition root binds the printer: `print: (p, mode) => printA6(p, manifest, mode)`.
//
// The speed rule (3.7) is derived by comparing the program the engine reflects (`applied`) with the current one,
// so commands, undo, redo and bar-deferred changes all follow the same rule:
//   - only live numbers differ     -> engine.setLive(nodeId, prop, v) with the CURRENT value, no evaluation
//   - only the tempo differs       -> engine.setTempo(bpm)
//   - only the voice differs       -> engine.setVoice / setVoiceMode (not code)
//   - anything that prints differs -> print, then engine.evaluate(printed, playing). It never starts playback.
//   - only meta differs (pins)     -> nothing.
// A mute/solo-only change (or any change with { atNextBar: true }) is deferred to engine.atNextCycle while the
// engine is playing and `nextBar` is on. While a bar is pending, every later change joins it instead of running now.
//
// Live number held as the head literal of a chain (`{ type: 'literal', value: { t: 'live' } }`) is not supported in
// 0.1: the summary ignores literals, so such a change counts as a printed change and re-evaluates.

import { computed, reactive, shallowRef } from 'vue'
import * as commands from '../../core/tree/index.js'
import { createHistory, createProgram, findNode, tracksOf, validateProgram } from '../../core/tree/index.js'
import { freezeInDev } from '../../core/tree/immutable.js'

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/tree').Value} Value */

export const STORAGE_KEY = 'narsil.project.v1'
const SAVE_DELAY = 500
const NOTHING = 'Nothing changed.'

const sortKeys = (/** @type {any} */ v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v

/** @type {WeakMap<object, any>} */
const summaries = new WeakMap()

/** The live numbers, the tempo, the voice and the printable skeleton of a program. Cached per program object. */
function summarize(/** @type {Program} */ program) {
  const cached = summaries.get(program)
  if (cached) return cached
  /** @type {Map<string, number>} */
  const live = new Map()
  let tempo
  const visit = (/** @type {any} */ x) => {
    if (!x || typeof x !== 'object') return
    if (Array.isArray(x)) return x.forEach(visit)
    if (x.type === 'tempo') tempo = x.bpm
    if (x.props && typeof x.props === 'object') {
      for (const [k, v] of Object.entries(x.props)) if (v && v.t === 'live') live.set(`${x.id}\u0000${k}`, v.v)
    }
    for (const v of Object.values(x)) visit(v)
  }
  visit(program.children)

  // The skeleton: what the printer sees, keys sorted. Live `v` and the tempo are erased; so are the voice and meta.
  const skeleton = (/** @type {boolean} */ withState) =>
    JSON.stringify(program.children, (k, v) => {
      if (v && typeof v === 'object' && v.t === 'live') return sortKeys({ ...v, v: 0 })
      if (v && typeof v === 'object' && v.type === 'tempo') return { type: 'tempo', id: v.id }
      if (k === 'state' && !withState) return undefined
      return sortKeys(v)
    })
  const out = { live, tempo, voice: program.voice, skeleton: skeleton(true), skeletonNoState: skeleton(false) }
  summaries.set(program, out)
  return out
}

/** What has to happen to the engine to go from one program to another (the tempo and voice are included). */
export function diffEffects(/** @type {Program} */ prev, /** @type {Program} */ next) {
  if (prev === next) return { live: [], tempo: undefined, voice: [], evaluate: false, stateOnly: false }
  const a = summarize(prev)
  const b = summarize(next)
  /** @type {{ nodeId: string, prop: string, value: number }[]} */
  const live = []
  for (const [key, value] of b.live) {
    if (a.live.has(key) && a.live.get(key) !== value) {
      const [nodeId, prop] = key.split('\u0000')
      live.push({ nodeId, prop, value })
    }
  }
  /** @type {any[]} */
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
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)

/**
 * Check a saved project and tidy it: the meta shape must be right, and pins and tags that point at nodes that do
 * not exist are dropped. Returns the program, or a problem string.
 * @returns {Program | string}
 */
function checkSaved(/** @type {any} */ parsed, /** @type {any} */ manifest) {
  const problems = validateProgram(parsed, manifest)
  if (problems.length) return problems[0].message
  const m = parsed.meta
  if (!isObj(m)) return 'meta is missing'
  if (typeof m.name !== 'string') return 'meta.name must be a string'
  if (typeof m.nextId !== 'number') return 'meta.nextId must be a number'
  if (!Array.isArray(m.pinned)) return 'meta.pinned must be an array'
  for (const k of ['tags', 'displayNames', 'colors']) if (!isObj(m[k])) return `meta.${k} must be an object`
  if (!Array.isArray(parsed.children) || !isObj(parsed.voice)) return 'children or voice is missing'
  const exists = (/** @type {string} */ id) => !!findNode(parsed, id, manifest)
  const pinned = m.pinned.filter((p) => isObj(p) && typeof p.nodeId === 'string' && typeof p.prop === 'string' && exists(p.nodeId))
  const tags = Object.fromEntries(Object.entries(m.tags).filter(([id, v]) => Array.isArray(v) && exists(id)))
  return { ...parsed, meta: { ...m, pinned, tags } }
}

/**
 * @param {{
 *   engine: import('../../contracts/engine').Engine,
 *   manifest: import('../../contracts/manifest').Manifest,
 *   print: import('../../contracts/tree').Print,
 *   storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
 *   template?: () => Program,
 *   storageKey?: string,
 *   autoload?: boolean,
 *   makeRiser?: (program: Program) => Program | { program: Program } | { refused: string }
 * }} options
 *   makeRiser builds the riser track (the snippet builder) for a project that has none; without it the toggle is
 *   disabled for such a project (`canRiser` is false).
 */
export function createStore({ engine, manifest, print, storage, template = createProgram, storageKey = STORAGE_KEY, autoload = true, makeRiser }) {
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
  let dirty = false
  let disposed = false
  /** What the engine reflects for code and live sliders (updated when we evaluate or write a slider). */
  let applied = program.value
  /** What the engine reflects for tempo and voice (these are never deferred). */
  let appliedSide = program.value
  let barPending = false
  /** @type {Promise<unknown>} resolves when every evaluation started so far has finished */
  let pending = Promise.resolve()

  const isRiser = (/** @type {any} */ t, /** @type {Program} */ p = program.value) => t.label === 'riser' || (p.meta.tags[t.id] ?? []).includes('riser')
  const hasRiser = (/** @type {Program} */ p) => tracksOf(p).some((t) => isRiser(t, p))
  const canRiser = computed(() => hasRiser(program.value) || typeof makeRiser === 'function')

  // ------------------------------------------------------------------ engine effects

  function evaluateNow() {
    applied = program.value
    let p
    try {
      const printed = print(program.value, 'display')
      p = Promise.resolve(engine.evaluate(printed, engine.playing))
    } catch (e) {
      p = Promise.reject(e)
    }
    p = p.then(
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

  /** Tempo and voice go straight to the engine; they are not code and are never held for the bar. */
  function syncSide() {
    const e = diffEffects(appliedSide, program.value)
    appliedSide = program.value
    if (e.tempo !== undefined) engine.setTempo(e.tempo)
    for (const v of e.voice) {
      if (v.mode !== undefined) engine.setVoiceMode(v.mode)
      else engine.setVoice(v.prop, v.value)
    }
  }

  /** Bring the engine's code and sliders up to the current program. Runs now or at the bar. */
  function flush() {
    if (disposed) return
    barPending = false
    const e = diffEffects(applied, program.value)
    if (e.evaluate) return evaluateNow()
    applied = program.value
    let missed = false
    for (const l of e.live) if (engine.setLive(l.nodeId, l.prop, l.value) === false) missed = true
    // A slider the engine does not know yet (an evaluation is in flight): evaluate once it settles.
    if (missed) pending = pending.then(() => (disposed ? undefined : evaluateNow()))
  }

  function sync({ atNextBar = false } = {}) {
    syncSide()
    if (barPending) return // joins the bar that is already scheduled
    const e = diffEffects(applied, program.value)
    if (!e.evaluate && !e.live.length) return
    const defer = engine.playing && (atNextBar || (state.nextBar && e.stateOnly))
    if (!defer) return flush()
    barPending = true
    engine.atNextCycle(flush)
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
      if (isRiser(t, next)) continue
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
   * Run one history step made of one or more tree commands. A refusal changes nothing. History only sees a command
   * that fully succeeded: a command that throws is refused and leaves the program and the history as they were.
   * @param {(p: Program) => any} command
   */
  function applyCommand(command, { coalesce = false, atNextBar = false } = {}) {
    const prev = program.value
    let result
    try {
      result = history.apply(command)
    } catch (e) {
      return { refused: String(/** @type {any} */ (e)?.message ?? e) }
    }
    if (result.refused) return { refused: result.refused }
    if (result.noop) return { program: prev, noop: true }
    if (result.coalesceKey && !coalesce && !state.dragging) history.commit()
    const next = result.program
    afterChange(prev, next)
    const effects = diffEffects(applied, next)
    sync({ atNextBar })
    return { program: next, effects, done: pending }
  }

  /** @param {any[]} steps tree commands as [name, args] or functions, run one after the other as one undo step */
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
    const effects = diffEffects(applied, next)
    sync()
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
    barPending = false // the evaluation below carries everything held for the bar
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
      dirty = false
      return true
    } catch {
      return false // storage full or blocked: the project stays in memory
    }
  }
  function scheduleSave() {
    dirty = true
    if (!storage || disposed) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(save, SAVE_DELAY)
  }

  /** Restore the saved project when it parses, validates and has a sound meta; otherwise start from the template. */
  function load() {
    let restored = null
    let problem = null
    try {
      const raw = storage?.getItem(storageKey)
      if (raw) {
        const checked = checkSaved(JSON.parse(raw), manifest)
        if (typeof checked === 'string') problem = checked
        else restored = checked
      }
    } catch (e) {
      problem = String(/** @type {any} */ (e)?.message ?? e)
    }
    const next = freezeInDev(restored ?? template())
    // Everything is ready: swap program and history together.
    const fresh = createHistory(next)
    history = fresh
    program.value = next
    barPending = false
    state.selection.nodeId = null
    state.selection.prop = null
    state.errors = {}
    state.canUndo = state.canRedo = false
    mutedSinceDrop.clear()
    dirty = false
    // Make the engine match: tempo and voice always when something was restored or the engine is running.
    if (restored || engine.booted) {
      engine.setVoiceMode(next.voice.mode)
      for (const [k, v] of Object.entries(next.voice.props ?? {})) if (/** @type {any} */ (v)?.t === 'num' || /** @type {any} */ (v)?.t === 'live') engine.setVoice(/** @type {any} */ (k), /** @type {any} */ (v).v)
      if (engine.booted) {
        const t = next.children.find((s) => s.type === 'tempo')
        if (t) engine.setTempo(/** @type {any} */ (t).bpm)
      }
    }
    appliedSide = next
    applied = next
    if (engine.booted) evaluateNow() // not play(): a stopped engine stays stopped
    return { restored: !!restored, problem }
  }
  if (autoload && storage) load()

  const onHide = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && dirty) save()
  }
  const onPageHide = () => {
    if (dirty) save()
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onHide)
  if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide)

  function dispose() {
    if (dirty) save()
    clearTimeout(saveTimer)
    saveTimer = null
    disposed = true
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onHide)
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide)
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

  /** Build: bring the riser in or take it out, at the next bar. Needs a riser track, or `makeRiser` to add one. */
  function riser(on) {
    const want = on ? 'on' : 'mute'
    const existing = tracksOf(program.value).find((t) => isRiser(t))
    if (existing) return batch([['setTrackState', { trackId: existing.id, state: want }]], { atNextBar: true })
    if (!on) return { refused: NOTHING }
    if (typeof makeRiser !== 'function') return { refused: 'No riser in this project' }
    return batch(
      [
        (p) => {
          const made = /** @type {any} */ (makeRiser(p))
          if (made?.refused) return made
          const next = made?.type === 'program' ? made : made?.program
          if (!next) return { refused: 'No riser in this project' }
          return { program: freezeInDev(next), inverse: p }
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
    canRiser,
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
