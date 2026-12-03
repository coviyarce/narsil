// The printer (PLAN 3.6): tree to Strudel code, plus the spans that map every piece and property back to its text.
//
// Layout
//   setcpm(140/4)                                       Tempo first
//
//   acid: n("0 2 4".add("<7 5>")).scale('g:minor')      a track: label, head module and transforms on one line
//     .s('supersaw')                                    then one line per module, indented two spaces
//     .orbit(1)                                         the Mixer always ends with .orbit(n), from the track
//
//   all(x => x.djf(slider(0.5, 0, 1)))                  Master last
//
// Spans: every node has one span for its whole text and every printed property has one (with `prop`). Inside them
// every character that is not whitespace belongs to a leaf span (label, function, pattern, number, name,
// punctuation, comment), so the OLED can colour all of it and a tap always lands on something. Spans nest and never
// cross. A property's own spans (its `.method(`, its value, its `)`) carry the same `nodeId` and `prop`; the
// outermost one of them is the property's whole range. For a live value the first number leaf is the value itself
// (the slider id is slider_<its from>); the range minimum and maximum follow it.

import seed from '../manifest/seed.json'
import { defaultValue, tracksOf } from '../tree/nodes.js'
import { rhythmText } from './rhythm.js'
import { printsNoteNames } from './notes.js'
import { Writer } from './writer.js'

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/tree').Value} Value */
/** @typedef {import('../../contracts/tree').Chain} Chain */
/** @typedef {import('../../contracts/tree').TrackNode} TrackNode */
/** @typedef {import('../../contracts/tree').PieceNode} PieceNode */
/** @typedef {import('../../contracts/tree').PrintMode} PrintMode */
/** @typedef {import('../../contracts/tree').Printed} Printed */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */
/** @typedef {import('../../contracts/manifest').Piece} Piece */
/** @typedef {import('../../contracts/manifest').Prop} Prop */

const STATE_PREFIX = { on: '', mute: '_', solo: 'S' }

/** Shortest exact decimal text of a number: 0.5, 7, -14, 0.12. */
export function fmt(/** @type {number} */ v) {
  if (!Number.isFinite(v)) {
    // @ts-ignore Vite's flag; undefined outside Vite
    if (import.meta.env?.DEV) throw new Error(`Cannot print ${v}: a number must be finite`)
    return '0'
  }
  return Object.is(v, -0) ? '0' : String(v)
}

/** Round to the decimals of a property's step, so 0.1 + 0.2 prints 0.3 and not 0.30000000000000004. */
export function roundToStep(/** @type {number} */ v, /** @type {number | undefined} */ step) {
  if (!Number.isFinite(v) || !step || !Number.isFinite(step)) return v
  const m = /^(?:\d*\.(\d+))?(?:e-(\d+))?$/i.exec(String(step))
  const decimals = Math.min(12, (m?.[1]?.length ?? 0) + Number(m?.[2] ?? 0))
  return Number(v.toFixed(decimals))
}

/** A single double-quoted string literal: Strudel highlights it as a pattern. */
const QUOTED = /^"(?:[^"\\\n]|\\.)*"$/

/** Rhythm tokens are the app's own text; mini values are validated by setProp and printed as they are. */
const escDouble = (/** @type {string} */ s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
const escSingle = (/** @type {string} */ s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

/** True when a value is the property's manifest default. */
function equalsDefault(/** @type {Value} */ value, /** @type {Prop} */ prop) {
  const d = prop.default
  if (d === undefined || d === null) return false
  switch (value.t) {
    case 'num': return typeof d === 'number' && d === roundToStep(value.v, prop.step)
    case 'name': return typeof d !== 'object' && String(d) === value.v
    case 'mini': return typeof d !== 'object' && String(d) === value.src
    default: return false
  }
}

/**
 * Print a program.
 * @param {Program} program
 * @param {Manifest} manifest
 * @param {PrintMode} [mode] 'display' is what the OLED shows and what runs; 'export' adds the voice as a comment
 * @returns {Printed}
 */
export function print(program, manifest, mode = 'display') {
  const w = new Writer()
  const tracks = new Map(tracksOf(program).map((t) => [t.id, t]))
  const ctx = { w, manifest, tracks }

  const tempos = program.children.filter((s) => s.type === 'tempo')
  const masters = program.children.filter((s) => s.type === 'master')
  const middle = program.children.filter((s) => s.type !== 'tempo' && s.type !== 'master')

  /** @type {(() => void)[]} */
  const parts = []
  for (const s of tempos) parts.push(() => printTempo(w, /** @type {any} */ (s)))
  for (const s of middle) {
    if (s.type === 'track') parts.push(() => printTrack(ctx, s))
    else if (s.type === 'raw') parts.push(() => w.leaf(s.src, 'function', s.id))
  }
  if (mode === 'export') parts.push(() => printVoice(w, program.voice))
  for (const s of masters) if (Object.keys(/** @type {any} */ (s).props).length) parts.push(() => printMaster(ctx, /** @type {any} */ (s)))

  parts.forEach((part, i) => {
    if (i) w.raw('\n\n')
    part()
  })
  if (w.code) w.raw('\n')
  return { code: w.code, spans: w.sortedSpans() }
}

// ---------------------------------------------------------------- statements

function printTempo(/** @type {Writer} */ w, /** @type {any} */ t) {
  w.wrap(t.id, 'function', undefined, () => {
    w.leaf('setcpm', 'function', t.id)
    w.leaf('(', 'punctuation', t.id)
    w.leaf(fmt(t.bpm), 'number', t.id, 'bpm')
    w.leaf('/', 'punctuation', t.id)
    w.leaf('4', 'number', t.id)
    w.leaf(')', 'punctuation', t.id)
  })
}

/** The voice drives Web Audio, not code: export mode writes it as a comment so the file still says what it was. */
function printVoice(/** @type {Writer} */ w, /** @type {any} */ voice) {
  let text = `// voice: ${voice.mode === 'off' ? 'off' : `microphone ${voice.mode}`}`
  if (voice.mode !== 'off') {
    for (const [name, v] of Object.entries(voice.props ?? {})) {
      const n = /** @type {any} */ (v)
      if (n && (n.t === 'num' || n.t === 'live')) text += `, ${name} ${fmt(n.v)}`
    }
  }
  w.leaf(text, 'comment', voice.id)
}

const DOCUMENTED = new Set(seed.entries.filter((e) => e.documented).map((e) => e.name))

/**
 * The Master's properties in order: the manifest's Master piece orders them when there is one; otherwise every key
 * must be a documented Strudel name (djf), so a stray key can never print an invented method.
 */
function masterEntries(/** @type {Manifest} */ manifest, /** @type {any} */ m) {
  const entries = Object.entries(m.props)
  const piece = manifest.byId('master')
  if (piece) {
    const order = piece.props.map((p) => p.name)
    const at = (/** @type {string} */ k) => (order.includes(k) ? order.indexOf(k) : order.length)
    return entries.sort((a, b) => at(a[0]) - at(b[0]))
  }
  return entries.filter(([k]) => {
    if (DOCUMENTED.has(k)) return true
    // @ts-ignore Vite's flag; undefined outside Vite
    if (import.meta.env?.DEV) throw new Error(`Master property '${k}' is not a documented Strudel name`)
    return false
  })
}

function printMaster(/** @type {any} */ ctx, /** @type {any} */ m) {
  const { w } = ctx
  w.wrap(m.id, 'function', undefined, () => {
    w.leaf('all', 'function', m.id)
    w.leaf('(', 'punctuation', m.id)
    w.leaf('x', 'function', m.id)
    w.raw(' ')
    w.leaf('=>', 'punctuation', m.id)
    w.raw(' ')
    w.leaf('x', 'function', m.id)
    for (const [name, value] of masterEntries(ctx.manifest, m)) {
      w.wrap(m.id, 'function', name, () => {
        w.leaf('.', 'punctuation', m.id, name)
        w.leaf(name, 'function', m.id, name)
        w.leaf('(', 'punctuation', m.id, name)
        printValue(ctx, /** @type {Value} */ (value), m.id, name, '', null)
        w.leaf(')', 'punctuation', m.id, name)
      })
    }
    w.leaf(')', 'punctuation', m.id)
  })
}

function printTrack(/** @type {any} */ ctx, /** @type {TrackNode} */ t) {
  const { w } = ctx
  if (t.leading) {
    const text = t.leading.endsWith('\n') ? t.leading : `${t.leading}\n`
    for (const line of text.split('\n').slice(0, -1)) {
      const body = line.trim()
      if (body) {
        w.raw(line.slice(0, line.indexOf(body)))
        w.leaf(body, 'comment', t.id)
      }
      w.raw('\n')
    }
  }
  w.wrap(t.id, 'label', undefined, () => {
    w.leaf(`${STATE_PREFIX[t.state] ?? ''}${t.label}`, 'label', t.id)
    w.leaf(':', 'punctuation', t.id)
    w.raw(' ')
    printChain(ctx, t.chain, '', t)
  })
}

// ---------------------------------------------------------------- chains and pieces

/**
 * A chain: the head and the transforms on the first line, then one line per module, indented two spaces beyond
 * `indent`.
 */
function printChain(/** @type {any} */ ctx, /** @type {Chain} */ chain, /** @type {string} */ indent, /** @type {TrackNode | null} */ track) {
  const { w, manifest } = ctx
  w.wrap(chain.id, 'function', undefined, () => {
    const head = /** @type {any} */ (chain.head)
    if (head.type === 'raw') w.leaf(head.src, 'function', head.id)
    else if (head.type === 'literal') w.wrap(head.id, 'function', undefined, () => printValue(ctx, head.value, head.id, undefined, indent, track))
    else printHead(ctx, head, indent, track)

    for (const link of chain.links) {
      if (link.type === 'raw') {
        w.raw(`\n${indent}  `)
        w.leaf(link.src, 'function', link.id)
        continue
      }
      const piece = manifest.byId(link.piece)
      if (!piece) continue
      if (piece.form === 'group') {
        const entries = groupEntries(ctx, piece, link, track)
        if (!entries.length) continue
        w.raw(`\n${indent}  `)
        printModule(ctx, piece, link, entries, false, indent, track)
      } else printMethod(ctx, piece, link, indent, track)
    }
  })
}

function printHead(/** @type {any} */ ctx, /** @type {PieceNode} */ node, /** @type {string} */ indent, /** @type {TrackNode | null} */ track) {
  const { w, manifest } = ctx
  const piece = manifest.byId(node.piece)
  if (!piece) {
    w.leaf('silence', 'function', node.id)
    return
  }
  if (piece.form === 'group') {
    const entries = groupEntries(ctx, piece, node, track)
    if (entries.length) printModule(ctx, piece, node, entries, !!piece.head, indent, track)
    else w.leaf('silence', 'function', node.id)
  } else if (piece.form === 'value') {
    w.wrap(node.id, 'function', undefined, () => w.leaf(piece.fn ?? piece.id, 'function', node.id))
  } else printCall(ctx, piece, node, false, indent, track)
}

/** `.fast(2)`, `.rev()`: a function piece used as a link. */
function printMethod(/** @type {any} */ ctx, /** @type {Piece} */ piece, /** @type {PieceNode} */ node, /** @type {string} */ indent, /** @type {TrackNode | null} */ track) {
  printCall(ctx, piece, node, true, indent, track)
}

/** `stack(a, b)` or `.fast(2)`: the properties are the arguments, in manifest order. */
function printCall(/** @type {any} */ ctx, /** @type {Piece} */ piece, /** @type {PieceNode} */ node, /** @type {boolean} */ dotted, /** @type {string} */ indent, /** @type {TrackNode | null} */ track) {
  const { w } = ctx
  w.wrap(node.id, 'function', undefined, () => {
    if (dotted) w.leaf('.', 'punctuation', node.id)
    w.leaf(piece.fn ?? piece.id, 'function', node.id)
    w.leaf('(', 'punctuation', node.id)
    let first = true
    for (const prop of piece.props) {
      const value = node.props[prop.name] ?? defaultValue(prop)
      if (!value) continue
      if (!first) {
        w.leaf(',', 'punctuation', node.id)
        w.raw(' ')
      }
      first = false
      w.wrap(node.id, 'function', prop.name, () => printValue(ctx, value, node.id, prop.name, indent, track, prop.step))
    }
    w.leaf(')', 'punctuation', node.id)
  })
}

/**
 * The properties of a module that print: primary, live, or different from the default, in manifest order. The
 * hidden orbit prints the track's orbit; an unset or dangling track reference prints nothing.
 * @returns {{ prop: Prop, value: Value }[]}
 */
function groupEntries(/** @type {any} */ ctx, /** @type {Piece} */ piece, /** @type {PieceNode} */ node, /** @type {TrackNode | null} */ track) {
  /** @type {{ prop: Prop, value: Value }[]} */
  const out = []
  for (const prop of piece.props) {
    if (prop.hidden) {
      if (prop.method === 'orbit' && track) out.push({ prop, value: { t: 'num', v: track.orbit } })
      continue
    }
    if (!prop.method) continue
    let value = node.props[prop.name]
    if (value === undefined) {
      if (prop.type === 'trackref') continue
      value = defaultValue(prop)
      if (value === undefined) continue
    }
    if (value.t === 'track' && !ctx.tracks.has(value.ref)) continue
    if (prop.primary || value.t === 'live' || !equalsDefault(value, prop)) out.push({ prop, value })
  }
  // Notes written as note names print note("...") and play as they are: the key is not printed (notes.js).
  if (out.some((e) => e.prop.type === 'notes' && printsNoteNames(e.value))) return out.filter((e) => e.prop.type !== 'scale')
  return out
}

/** A module: its properties contiguously, one range of code. A head module's first property is the head call. */
function printModule(/** @type {any} */ ctx, /** @type {Piece} */ piece, /** @type {PieceNode} */ node, /** @type {{ prop: Prop, value: Value }[]} */ entries, /** @type {boolean} */ isHead, /** @type {string} */ indent, /** @type {TrackNode | null} */ track) {
  const { w } = ctx
  w.wrap(node.id, 'function', undefined, () => {
    entries.forEach(({ prop, value }, i) => {
      const bare = isHead && i === 0 && prop === piece.props[0]
      w.wrap(node.id, 'function', prop.name, () => {
        if (!bare) w.leaf('.', 'punctuation', node.id, prop.name)
        const method = prop.type === 'notes' && printsNoteNames(value) ? 'note' : /** @type {string} */ (prop.method)
        w.leaf(method, 'function', node.id, prop.name)
        w.leaf('(', 'punctuation', node.id, prop.name)
        printValue(ctx, value, node.id, prop.name, indent, track, prop.step)
        w.leaf(')', 'punctuation', node.id, prop.name)
      })
    })
  })
}

// ---------------------------------------------------------------- values

/** Print one value. `nodeId` and `prop` own the leaves (a nested chain brings its own nodes). */
function printValue(/** @type {any} */ ctx, /** @type {Value} */ value, /** @type {string} */ nodeId, /** @type {string | undefined} */ prop, /** @type {string} */ indent, /** @type {TrackNode | null} */ track, /** @type {number | undefined} */ step = undefined) {
  const { w } = ctx
  switch (value.t) {
    case 'num':
      w.leaf(fmt(roundToStep(value.v, step)), 'number', nodeId, prop)
      break
    case 'live':
      w.leaf('slider', 'function', nodeId, prop)
      w.leaf('(', 'punctuation', nodeId, prop)
      w.leaf(fmt(roundToStep(value.v, step)), 'number', nodeId, prop)
      w.leaf(',', 'punctuation', nodeId, prop)
      w.raw(' ')
      w.leaf(fmt(value.min), 'number', nodeId, prop)
      w.leaf(',', 'punctuation', nodeId, prop)
      w.raw(' ')
      w.leaf(fmt(value.max), 'number', nodeId, prop)
      w.leaf(')', 'punctuation', nodeId, prop)
      break
    case 'name':
      w.leaf(`'${escSingle(value.v)}'`, 'name', nodeId, prop)
      break
    case 'mini':
      w.leaf(`"${value.src}"`, 'pattern', nodeId, prop)
      break
    case 'rhythm':
      w.leaf(`"${escDouble(rhythmText(value))}"`, 'pattern', nodeId, prop)
      break
    case 'track': {
      const target = ctx.tracks.get(value.ref)
      if (target) w.leaf(`"${target.orbit}"`, 'pattern', nodeId, prop)
      break
    }
    case 'chain':
      printChain(ctx, value.chain, indent, track)
      break
    case 'chains':
      // The children of a container, one per line, two spaces in; the caller writes the parentheses.
      if (!value.chains.length) break
      w.raw('\n')
      value.chains.forEach((c, i) => {
        w.raw(`${indent}  `)
        printChain(ctx, c, `${indent}  `, track)
        if (i < value.chains.length - 1) w.leaf(',', 'punctuation', nodeId, prop)
        w.raw('\n')
      })
      w.raw(indent)
      break
    case 'raw':
      w.leaf(value.src, QUOTED.test(value.src) ? 'pattern' : 'function', nodeId, prop)
      break
  }
}
