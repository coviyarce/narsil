// The step-note model (PLAN 3.9): a Notes track's melody as a grid, one scale degree (or a rest) per step.
// Pure JS, no Strudel and no Vue. The model is { bars, perBar, cells }, with cells a flat array of
// bars * perBar entries: a degree (an integer, 0 is the first note of the key) or null for a rest.
//
// What the grid can show, in mini-notation:
//   "0 ~ 3 ~ 7 ~ 5 ~"            one bar, one word per step; "~" or "-" is a rest
//   "<[0 2 4 7] [3 5 7 9]>"      several bars, every bar with the same number of steps
//   "<0 4>"                      several bars of one step each
// Anything else (repeats, groups inside a bar, note names, chords, ranges, Add and Subtract chains with an amount
// the grid cannot line up) is refused with a reason, and the editor offers Convert to steps or Edit as text.
import { BASE_OCTAVE, nameOfMidi, noteToDegree } from '../props/degrees.js'

export const MAX_PER_BAR = 32
export const MAX_BARS = 8
/** The steps per bar the picker offers (a value read from the pattern is offered too). */
export const STEP_CHOICES = [4, 8, 16]
export const BAR_CHOICES = [1, 2, 4]
/** The first and last MIDI note of the default pitch range: the piano's two octaves and its top C. */
export const LOW_MIDI = 12 * (BASE_OCTAVE + 1)
export const HIGH_MIDI = LOW_MIDI + 24

/** @typedef {{ bars: number, perBar: number, cells: (number | null)[] }} NotesModel */
/** @typedef {{ ok: true, model: NotesModel } | { ok: false, reason: string }} Parsed */

const REST = new Set(['~', '-'])
const DEGREE = /^-?\d+$/

/** @returns {{ words: string[] } | { reason: string }} */
function words(/** @type {string} */ text) {
  const out = []
  for (const w of text.trim().split(/\s+/).filter(Boolean)) {
    if (REST.has(w) || DEGREE.test(w)) out.push(w)
    else return { reason: reason(w) }
  }
  return { words: out }
}

function reason(/** @type {string} */ w) {
  if (/[*/!@?]/.test(w)) return `"${w}" repeats or stretches a note, and the grid has one note per step.`
  if (/[,|:]/.test(w)) return `"${w}" plays several notes at once, and the grid has one note per step.`
  if (/[<>[\]()]/.test(w)) return `"${w}" nests a pattern inside a pattern, and the grid has one note per step.`
  if (/\./.test(w)) return `"${w}" is not a whole number, and the grid shows the notes of the key.`
  if (/^[a-g][#bs]?\d*$/i.test(w)) return `"${w}" is a note name, and the grid reads numbers of the key.`
  return `"${w}" is not a number or a rest, so the grid cannot show it.`
}

const toCells = (/** @type {string[]} */ ws) => ws.map((w) => (REST.has(w) ? null : Number(w)))

/**
 * Read mini-notation into a model, or say why the grid cannot show it.
 * @param {string} src
 * @returns {Parsed}
 */
export function parseNotes(src) {
  const text = String(src ?? '').trim()
  if (!text) return { ok: false, reason: 'The pattern is empty.' }
  // One bar in brackets.
  const single = /^\[([^[\]<>]*)\]$/.exec(text)
  if (single) return parseNotes(single[1])
  if (text.startsWith('<')) {
    if (!text.endsWith('>') || text.indexOf('>') !== text.length - 1) return { ok: false, reason: 'The pattern mixes several groups, and the grid shows one line of steps or one <…> of bars.' }
    const inner = text.slice(1, -1).trim()
    if (!inner) return { ok: false, reason: 'The <…> is empty.' }
    if (inner.includes('[')) {
      const bars = []
      let rest = inner
      while (rest) {
        const m = /^\[([^[\]<>]*)\]\s*/.exec(rest)
        if (!m) return { ok: false, reason: 'Inside <…> every bar must be a [group] of notes, and this one is not.' }
        const w = words(m[1])
        if ('reason' in w) return { ok: false, reason: w.reason }
        if (!w.words.length) return { ok: false, reason: 'A bar in <…> is empty.' }
        bars.push(toCells(w.words))
        rest = rest.slice(m[0].length)
      }
      const perBar = bars[0].length
      if (bars.some((b) => b.length !== perBar)) return { ok: false, reason: 'The bars have different numbers of steps, and the grid needs the same number in every bar.' }
      return fit(bars.length, perBar, bars.flat())
    }
    const w = words(inner)
    if ('reason' in w) return { ok: false, reason: w.reason }
    return fit(w.words.length, 1, toCells(w.words))
  }
  const w = words(text)
  if ('reason' in w) return { ok: false, reason: w.reason }
  return fit(1, w.words.length, toCells(w.words))
}

function fit(bars, perBar, cells) {
  if (bars > MAX_BARS) return { ok: false, reason: `It has ${bars} bars, and the grid shows up to ${MAX_BARS}.` }
  if (perBar > MAX_PER_BAR) return { ok: false, reason: `A bar has ${perBar} steps, and the grid shows up to ${MAX_PER_BAR}.` }
  return { ok: true, model: { bars, perBar, cells } }
}

/**
 * The mini-notation of a model: "0 ~ 3 ~" for one bar, "<[0 ~ 3 ~] [2 ~ 5 ~]>" for more, "<0 4>" when every
 * bar has one step.
 * @param {NotesModel} m
 */
export function printNotes(m) {
  const word = (/** @type {number | null} */ c) => (c === null ? '~' : String(c))
  const bar = (/** @type {number} */ b) => m.cells.slice(b * m.perBar, (b + 1) * m.perBar).map(word)
  if (m.bars === 1) return bar(0).join(' ')
  if (m.perBar === 1) return `<${m.cells.map(word).join(' ')}>`
  return `<${Array.from({ length: m.bars }, (_, b) => `[${bar(b).join(' ')}]`).join(' ')}>`
}

/** A fresh model of rests. */
export const emptyModel = (bars = 1, perBar = 16) => ({ bars, perBar, cells: new Array(bars * perBar).fill(null) })

/** Set one step (a degree, or null for a rest). Returns a new model. */
export function setCell(/** @type {NotesModel} */ m, /** @type {number} */ index, /** @type {number | null} */ degree) {
  if (index < 0 || index >= m.cells.length) return m
  if (m.cells[index] === degree) return m
  const cells = m.cells.slice()
  cells[index] = degree
  return { ...m, cells }
}

/** Click semantics: the same note again clears the step. */
export function toggleCell(/** @type {NotesModel} */ m, /** @type {number} */ index, /** @type {number} */ degree) {
  return setCell(m, index, m.cells[index] === degree ? null : degree)
}

/** Change the number of bars: new bars are rests, fewer bars drop the last ones. */
export function resizeBars(/** @type {NotesModel} */ m, /** @type {number} */ bars) {
  const cells = Array.from({ length: bars * m.perBar }, (_, i) => m.cells[i] ?? null)
  return { ...m, bars, cells }
}

/**
 * Change the steps per bar. Going finer puts every note on the step that keeps its place in the bar; going coarser
 * works only when no note sits on a step that would be dropped.
 * @returns {{ ok: true, model: NotesModel } | { ok: false, reason: string }}
 */
export function resizeSteps(/** @type {NotesModel} */ m, /** @type {number} */ perBar) {
  if (perBar === m.perBar) return { ok: true, model: m }
  const cells = new Array(m.bars * perBar).fill(null)
  for (let b = 0; b < m.bars; b++) {
    for (let s = 0; s < m.perBar; s++) {
      const v = m.cells[b * m.perBar + s]
      if (v === null) continue
      const at = (s * perBar) / m.perBar
      if (!Number.isInteger(at)) return { ok: false, reason: `${perBar} steps a bar would move a note off its place, so the steps stay at ${m.perBar}.` }
      if (cells[b * perBar + at] !== null) return { ok: false, reason: `${perBar} steps a bar would put two notes on one step, so the steps stay at ${m.perBar}.` }
      cells[b * perBar + at] = v
    }
  }
  return { ok: true, model: { ...m, perBar, cells } }
}

/** The step a playhead (0 to 15 across one bar) is on, for a bar of perBar steps; -1 when it is not playing. */
export const playheadStep = (/** @type {number} */ head, /** @type {number} */ perBar) =>
  Number.isInteger(head) && head >= 0 ? Math.min(perBar - 1, Math.floor((head * perBar) / 16)) : -1

// ---------------------------------------------------------------- Add and Subtract chains

const gcd = (a, b) => (b ? gcd(b, a % b) : a)
const lcm = (a, b) => (a * b) / gcd(a, b)

/**
 * Flatten a chain value ({ t: 'chain', chain: { head: literal, links: [Add | Subtract ...] } }) into a model by doing
 * the sums. The amount of a link is either one number a bar (7, or <7 5> for a different one each bar) or as many
 * numbers as the notes have steps. A rest on either side is a rest. Anything else is refused with a reason.
 * @param {any} value
 * @returns {Parsed}
 */
export function flattenChain(value) {
  if (!value || value.t !== 'chain') return { ok: false, reason: 'This is not a chain of pieces.' }
  const chain = value.chain
  const head = chain?.head
  if (!head || head.type !== 'literal' || head.value?.t !== 'mini') return { ok: false, reason: 'The notes at the start of the chain are not plain numbers.' }
  const first = parseNotes(head.value.src)
  if (!first.ok) return first
  let m = first.model
  for (const link of chain.links ?? []) {
    const sign = link.piece === 'add' ? 1 : link.piece === 'subtract' ? -1 : 0
    if (!sign) return { ok: false, reason: `${link.piece ?? 'A piece'} changes the notes in a way the grid cannot show.` }
    const amount = link.props?.amount
    if (!amount || amount.t !== 'mini') return { ok: false, reason: `The amount of ${link.piece} is not a plain pattern of numbers.` }
    const a = parseNotes(amount.src)
    if (!a.ok) return { ok: false, reason: `The amount of ${link.piece}: ${a.reason}` }
    const am = a.model
    if (am.perBar !== 1 && am.perBar !== m.perBar) {
      return { ok: false, reason: `The amount of ${link.piece} has ${am.perBar} steps and the notes have ${m.perBar}, so they do not line up.` }
    }
    const bars = lcm(m.bars, am.bars)
    if (bars > MAX_BARS) return { ok: false, reason: `Adding these would make ${bars} bars, and the grid shows up to ${MAX_BARS}.` }
    const cells = []
    for (let b = 0; b < bars; b++) {
      for (let s = 0; s < m.perBar; s++) {
        const h = m.cells[(b % m.bars) * m.perBar + s]
        const x = am.cells[(b % am.bars) * am.perBar + (am.perBar === 1 ? 0 : s)]
        cells.push(h === null || x === null ? null : h + sign * x)
      }
    }
    m = { bars, perBar: m.perBar, cells }
  }
  return { ok: true, model: m }
}

// ---------------------------------------------------------------- the rows

/**
 * @typedef {{ id: string, degree: number | null, midi: number | null, label: string, inKey: boolean, root: boolean }} Row
 */

/**
 * The pitch rows of the grid, highest first. With a key they are the notes from C3 to C5, widened to hold every
 * note the pattern uses; only the notes of the key unless showAll. Without a key the rows are plain degrees.
 * @param {import('../props/degrees.js').Key | null} key
 * @param {(number | null)[]} cells
 * @param {boolean} showAll
 * @returns {Row[]}
 */
export function rowsFor(key, cells, showAll) {
  const used = cells.filter((c) => c !== null)
  if (!key) {
    const lo = Math.min(-4, ...used)
    const hi = Math.max(10, ...used)
    return Array.from({ length: hi - lo + 1 }, (_, i) => hi - i).map((d) => ({
      id: `d${d}`, degree: d, midi: null, label: `Note ${d}`, inKey: true, root: d === 0
    }))
  }
  const usedMidi = used.map((d) => midiOfDegree(d, key))
  const lo = Math.min(LOW_MIDI, ...usedMidi)
  const hi = Math.max(HIGH_MIDI, ...usedMidi)
  const rows = []
  for (let midi = hi; midi >= lo; midi--) {
    const degree = noteToDegree(midi, key)
    if (degree === null && !showAll) continue
    rows.push({
      id: `m${midi}`,
      degree,
      midi,
      label: nameOfPitch(midi, key),
      inKey: degree !== null,
      root: degree !== null && (((degree % key.intervals.length) + key.intervals.length) % key.intervals.length) === 0
    })
  }
  return rows
}

/** The MIDI number a degree plays in a key. */
export function midiOfDegree(/** @type {number} */ degree, /** @type {import('../props/degrees.js').Key} */ key) {
  const n = key.intervals.length
  const octave = Math.floor(degree / n)
  return LOW_MIDI + key.root + 12 * octave + key.intervals[degree - octave * n]
}

/** Where each mode's tonic sits in its parent major scale, in semitones above that major's tonic. */
const PARENT = {
  major: 0, ionian: 0, dorian: 2, phrygian: 4, lydian: 5, mixolydian: 7, minor: 9, aeolian: 9, locrian: 11,
  'harmonic minor': 9, 'melodic minor': 9, 'major pentatonic': 0, 'minor pentatonic': 9, 'whole tone': 0, blues: 9
}
const SHARP_MAJORS = new Set([7, 2, 9, 4, 11, 6])

/**
 * Do the notes of this key read with flats (Bb) rather than sharps (A#)? A root written with an accidental keeps it;
 * for a natural root the key signature of the mode's parent major scale decides (D major has F#, G minor has Bb).
 */
export function usesFlats(/** @type {import('../props/degrees.js').Key} */ key) {
  if ([1, 3, 6, 8, 10].includes(key.root)) return key.flats
  const parent = (((key.root - (PARENT[key.mode] ?? 0)) % 12) + 12) % 12
  return !SHARP_MAJORS.has(parent)
}

const nameOfPitch = (/** @type {number} */ midi, /** @type {import('../props/degrees.js').Key} */ key) => nameOfMidi(midi, usesFlats(key))

/** The name of a degree for words ("G3"), or "note 4" without a key. */
export const nameOfDegree = (/** @type {number} */ degree, /** @type {import('../props/degrees.js').Key | null} */ key) =>
  key ? nameOfPitch(midiOfDegree(degree, key), key) : `note ${degree}`
