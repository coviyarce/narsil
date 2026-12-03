// The piano-roll model (docs/NOTES-UX.md). Pure JS, no Strudel and no Vue.
//
// A Notes pattern in the roll is { bars, cells }: 16 steps a bar, cells a flat array of bars * 16 MIDI notes (null
// for a rest). One note per step. It is read straight from a plain pattern ("0 2 ~ 4 …", "<[…] […]>", note names);
// any other pattern is read through engine.queryNotes and flattened on the first edit.
//
// Storage: when every note is in the key the pattern is written as degrees ("0 2 ~ 4"), which prints
// n("…").scale(key); as soon as one note is outside the key it is written as note names ("g3 bb3 ~ e3"), which
// prints note("…") without the key (src/core/print/notes.js).
import { BASE_OCTAVE, midiOf, nameOfMidi, noteToDegree, parseKey } from '../props/degrees.js'

export const STEPS = 16
export const MAX_BARS = 8
export const BAR_CHOICES = [1, 2, 4, 8]
/** The roll's default range: C3 to C6. */
export const ROLL_LOW = 48
export const ROLL_HIGH = 84
/** The computer keys, in pitch order from C of the keyboard octave (the layout CpPiano uses). */
export const KEYMAP = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';', "'"]

/** @typedef {import('../props/degrees.js').Key} Key */
/** @typedef {{ bars: number, cells: (number | null)[] }} Roll */

export { parseKey }

// ---------------------------------------------------------------- keys and names

/** Where each mode's tonic sits in its parent major scale, in semitones above that major's tonic. */
const PARENT = {
  major: 0, ionian: 0, dorian: 2, phrygian: 4, lydian: 5, mixolydian: 7, minor: 9, aeolian: 9, locrian: 11,
  'harmonic minor': 9, 'melodic minor': 9, 'major pentatonic': 0, 'minor pentatonic': 9, 'whole tone': 0, blues: 9
}
const SHARP_MAJORS = new Set([7, 2, 9, 4, 11, 6])

/** Do the notes of this key read with flats (Bb) rather than sharps (A#)? G minor has Bb, D major has F#. */
export function usesFlats(/** @type {Key | null} */ key) {
  if (!key) return true
  if ([1, 3, 6, 8, 10].includes(key.root)) return key.flats
  const parent = (((key.root - (PARENT[key.mode] ?? 0)) % 12) + 12) % 12
  return !SHARP_MAJORS.has(parent)
}

/** "Bb3" for a MIDI note, spelled for the key. */
export const nameOf = (/** @type {number} */ midi, /** @type {Key | null} */ key) => nameOfMidi(midi, usesFlats(key))

/** The MIDI note a degree plays in a key (degree 0 is the root in octave 3, as n(0).scale(key) plays it). */
export function midiOfDegree(/** @type {number} */ degree, /** @type {Key} */ key) {
  const n = key.intervals.length
  const octave = Math.floor(degree / n)
  return 12 * (BASE_OCTAVE + 1) + key.root + 12 * octave + key.intervals[degree - octave * n]
}

export const inKey = (/** @type {number} */ midi, /** @type {Key | null} */ key) => !key || noteToDegree(midi, key) !== null
export const isRoot = (/** @type {number} */ midi, /** @type {Key | null} */ key) => !!key && ((midi - key.root) % 12 + 12) % 12 === 0

// ---------------------------------------------------------------- words

const REST = new Set(['~', '-', '.'])
const DEGREE = /^-?\d+$/
const NAME = /^([a-g])(#|♯|s|b|♭)?(-?\d+)?$/i

/**
 * One word of a pattern or of the text line: a rest, a degree of the key, or a note name.
 * `near` is the MIDI note a name without an octave lands closest to (the previous note).
 * @returns {{ rest: true } | { midi: number } | { reason: string }}
 */
export function readWord(/** @type {string} */ word, /** @type {Key | null} */ key, /** @type {number} */ near = 12 * (BASE_OCTAVE + 1) + (key?.root ?? 0)) {
  if (REST.has(word)) return { rest: true }
  if (DEGREE.test(word)) {
    if (!key) return { reason: `"${word}" is a number of the key, and this track has no key Narsil knows.` }
    return { midi: midiOfDegree(Number(word), key) }
  }
  const m = NAME.exec(word)
  if (m) {
    const acc = ['#', '♯', 's'].includes(m[2] ?? '') ? 1 : ['b', '♭'].includes(m[2] ?? '') ? -1 : 0
    const letter = m[1].toUpperCase() + (acc === 1 ? '#' : acc === -1 ? 'b' : '')
    if (m[3] !== undefined) {
      const midi = midiOf(letter + m[3])
      if (midi < 0 || midi > 127) return { reason: `"${word}" is outside the range of notes.` }
      return { midi }
    }
    // No octave: the one closest to the previous note.
    const pc = ((midiOf(letter + '4') % 12) + 12) % 12
    let best = near - (((near - pc) % 12) + 12) % 12
    if (near - best > 6) best += 12
    return { midi: best }
  }
  if (/[*/!@?]/.test(word)) return { reason: `"${word}" repeats or stretches a note; write one note per step.` }
  if (/[,:]/.test(word)) return { reason: `"${word}" plays several notes at once; the roll has one note per step.` }
  if (/[<>[\]()]/.test(word)) return { reason: `"${word}" is a group; write the notes one per step.` }
  if (/^-?\d*\.\d+$/.test(word)) return { reason: `"${word}" is not a whole number.` }
  return { reason: `"${word}" is not a note name (like G3 or Bb), a number of the key or a rest (~).` }
}

// ---------------------------------------------------------------- reading a stored pattern

/** Spread the words of one bar over 16 steps (each word on its first step); null when they do not divide 16. */
function spread(/** @type {(number | null)[]} */ words) {
  if (!words.length || STEPS % words.length) return null
  const out = new Array(STEPS).fill(null)
  words.forEach((w, k) => (out[(k * STEPS) / words.length] = w))
  return out
}

/**
 * Read a plain pattern straight into the roll: words a bar ("0 2 ~ 4", 1, 2, 4, 8 or 16 of them), "<[…] […]>" for
 * several bars, note names or degrees. Anything else is not direct (it is read through queryNotes instead).
 * @param {string} src
 * @param {Key | null} key
 * @returns {{ ok: true, roll: Roll } | { ok: false, reason: string }}
 */
export function readDirect(src, key) {
  const text = String(src ?? '').trim()
  if (!text) return { ok: true, roll: emptyRoll() }
  /** @type {string[][]} */
  let bars
  const alt = /^<\s*((?:\[[^[\]<>]*\]\s*)+)>$/.exec(text)
  if (alt) bars = [...alt[1].matchAll(/\[([^[\]]*)\]/g)].map((b) => b[1].trim().split(/\s+/).filter(Boolean))
  else if (/^[^[\]<>{}()]*$/.test(text)) bars = [text.split(/\s+/).filter(Boolean)]
  else if (/^\[[^[\]<>]*\]$/.test(text)) bars = [text.slice(1, -1).trim().split(/\s+/).filter(Boolean)]
  else return { ok: false, reason: 'The pattern uses groups or repeats.' }
  if (bars.length > MAX_BARS) return { ok: false, reason: `It has ${bars.length} bars.` }
  const cells = []
  let near = undefined
  for (const words of bars) {
    const notes = []
    for (const w of words) {
      const r = readWord(w, key, near)
      if ('reason' in r) return { ok: false, reason: r.reason }
      if ('midi' in r) {
        near = r.midi
        notes.push(r.midi)
      } else notes.push(null)
    }
    const bar = spread(notes)
    if (!bar) return { ok: false, reason: `A bar has ${words.length} steps, which do not divide 16.` }
    cells.push(...bar)
  }
  return { ok: true, roll: { bars: bars.length, cells } }
}

export const emptyRoll = (bars = 1) => ({ bars, cells: new Array(bars * STEPS).fill(null) })

/**
 * The pattern expression of a stored Notes value, for engine.queryNotes: a quoted mini-notation string, then the
 * Add and Subtract pieces (and any other method piece) as method calls. null when it cannot be written.
 * @param {any} value the stored Value, or undefined at the default
 * @param {any} manifest
 * @param {string} fallback the property default
 */
export function exprOf(value, manifest, fallback) {
  if (!value) return `"${fallback}"`
  if (value.t === 'mini') return `"${value.src}"`
  if (value.t === 'raw') return value.src
  if (value.t !== 'chain') return null
  const head = value.chain?.head
  if (!head || head.type !== 'literal' || head.value?.t !== 'mini') return null
  let out = `"${head.value.src}"`
  for (const link of value.chain.links ?? []) {
    if (link.type !== 'piece') return null
    const piece = manifest?.byId?.(link.piece)
    if (!piece?.fn) return null
    const args = []
    for (const p of piece.props) {
      const v = link.props?.[p.name] ?? (p.default !== undefined ? { t: typeof p.default === 'number' ? 'num' : 'mini', [typeof p.default === 'number' ? 'v' : 'src']: p.default } : undefined)
      if (!v) continue
      if (v.t === 'mini') args.push(`"${v.src}"`)
      else if (v.t === 'num' || v.t === 'live') args.push(String(v.v))
      else return null
    }
    out += `.${piece.fn}(${args.join(', ')})`
  }
  return out
}

/**
 * Turn a queryNotes answer (MIDI per step over several cycles) into a roll: the shortest loop of 1 to 8 bars that
 * repeats over everything queried. A pattern whose loop is longer keeps its first 8 bars (`truncated`).
 * @param {(number | null)[]} midi
 * @returns {{ roll: Roll, truncated: boolean }}
 */
export function rollFromQuery(midi) {
  const cycles = Math.floor(midi.length / STEPS)
  for (let p = 1; p <= Math.min(MAX_BARS, cycles); p++) {
    const n = p * STEPS
    let same = true
    for (let i = n; i < cycles * STEPS && same; i++) if (midi[i] !== midi[i % n]) same = false
    if (same) return { roll: { bars: p, cells: midi.slice(0, n) }, truncated: false }
  }
  const bars = Math.min(MAX_BARS, Math.max(1, cycles))
  return { roll: { bars, cells: midi.slice(0, bars * STEPS) }, truncated: cycles > bars }
}

// ---------------------------------------------------------------- writing

/** The stored word of one cell: a degree when `degrees`, else a lower-case note name with its octave. */
function storedWord(/** @type {number | null} */ midi, /** @type {Key | null} */ key, /** @type {boolean} */ degrees) {
  if (midi === null) return '~'
  if (degrees && key) return String(noteToDegree(midi, key))
  return nameOf(midi, key).toLowerCase()
}

/**
 * The mini-notation of a roll: degrees when every note is in the key, else note names. One bar is 16 words; more
 * bars are "<[…] […]>", one bar a cycle.
 * @param {Roll} roll
 * @param {Key | null} key
 * @returns {{ t: 'mini', src: string }}
 */
export function toValue(roll, key) {
  const degrees = !!key && roll.cells.every((c) => c === null || inKey(c, key))
  const bar = (b) => roll.cells.slice(b * STEPS, (b + 1) * STEPS).map((c) => storedWord(c, key, degrees)).join(' ')
  if (roll.bars === 1) return { t: 'mini', src: bar(0) }
  return { t: 'mini', src: `<${Array.from({ length: roll.bars }, (_, b) => `[${bar(b)}]`).join(' ')}>` }
}

/** The text line: note names, bars split by " | ". */
export function lineText(/** @type {Roll} */ roll, /** @type {Key | null} */ key) {
  const bar = (b) => roll.cells.slice(b * STEPS, (b + 1) * STEPS).map((c) => (c === null ? '~' : nameOf(c, key))).join(' ')
  return Array.from({ length: roll.bars }, (_, b) => bar(b)).join(' | ')
}

/**
 * Read the text line: words separated by spaces, "|" ends a bar. Each word is one step, from step 1; a bar left short
 * is filled with rests. Returns the roll, or every word that is wrong with its reason.
 * @param {string} text
 * @param {Key | null} key
 * @returns {{ ok: true, roll: Roll } | { ok: false, problems: { index: number, word: string, reason: string }[] }}
 */
export function parseLine(text, key) {
  const words = String(text ?? '').replace(/\|/g, ' | ').trim().split(/\s+/).filter(Boolean)
  const problems = []
  /** @type {(number | null)[][]} */
  const bars = [[]]
  let near = undefined
  words.forEach((w, index) => {
    if (w === '|') {
      bars.push([])
      return
    }
    let cur = bars[bars.length - 1]
    if (cur.length === STEPS) {
      cur = []
      bars.push(cur)
    }
    const r = readWord(w, key, near)
    if ('reason' in r) problems.push({ index, word: w, reason: r.reason })
    else if ('midi' in r) {
      near = r.midi
      cur.push(r.midi)
    } else cur.push(null)
  })
  while (bars.length > 1 && bars[bars.length - 1].length === 0) bars.pop()
  if (bars.length > MAX_BARS) problems.push({ index: -1, word: '', reason: `That is ${bars.length} bars; the roll holds up to ${MAX_BARS}.` })
  if (problems.length) return { ok: false, problems }
  const cells = bars.flatMap((b) => [...b, ...new Array(STEPS - b.length).fill(null)])
  return { ok: true, roll: { bars: bars.length, cells } }
}

// ---------------------------------------------------------------- edits

/** Put a note (or a rest) on a step. */
export function setStep(/** @type {Roll} */ roll, /** @type {number} */ step, /** @type {number | null} */ midi) {
  if (step < 0 || step >= roll.cells.length || roll.cells[step] === midi) return roll
  const cells = roll.cells.slice()
  cells[step] = midi
  return { ...roll, cells }
}

/** Click semantics: the same note again makes the step a rest. */
export const toggleStep = (/** @type {Roll} */ roll, /** @type {number} */ step, /** @type {number} */ midi) =>
  setStep(roll, step, roll.cells[step] === midi ? null : midi)

/** Change the number of bars: new bars repeat the existing ones (the loop sounds the same), fewer drop the last. */
export function setBars(/** @type {Roll} */ roll, /** @type {number} */ bars) {
  const n = roll.cells.length
  return { bars, cells: Array.from({ length: bars * STEPS }, (_, i) => roll.cells[i % n] ?? null) }
}

/** The pitch rows, highest first: C3 to C6, widened to hold every note used. */
export function rowsFor(/** @type {Roll} */ roll, /** @type {Key | null} */ key) {
  const used = roll.cells.filter((c) => c !== null)
  const hi = Math.max(ROLL_HIGH, ...used)
  const lo = Math.min(ROLL_LOW, ...used)
  const rows = []
  for (let midi = hi; midi >= lo; midi--) rows.push({ midi, label: nameOf(midi, key), inKey: inKey(midi, key), root: isRoot(midi, key), black: [1, 3, 6, 8, 10].includes(midi % 12) })
  return rows
}
