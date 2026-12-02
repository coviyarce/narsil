// Scale degree maths for the pattern editor (PLAN 3.9, 4.6). Pure JS, no Strudel import.
// A key is written like Strudel's scale name: 'g:minor', 'Bb:dorian', 'c#:minor pentatonic'. Degree 0 is the
// root in octave 3 (what n(0).scale('g:minor') plays), degree 1 the next note of the scale, and so on; a degree
// past the end of the scale continues in the next octave and a negative one goes below the root.

/** Semitones above the root for each mode name (tonal's names, lower case). */
export const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'melodic minor': [0, 2, 3, 5, 7, 9, 11],
  'major pentatonic': [0, 2, 4, 7, 9],
  'minor pentatonic': [0, 3, 5, 7, 10],
  'whole tone': [0, 2, 4, 6, 8, 10],
  blues: [0, 3, 5, 6, 7, 10]
}

const LETTERS = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

/** The octave whose root is degree 0. */
export const BASE_OCTAVE = 3

/** @typedef {{ root: number, flats: boolean, mode: string, intervals: number[], label: string }} Key */

/**
 * Read a key such as 'g:minor'. Returns null when the root or the mode is not one this table knows.
 * @param {string} text
 * @returns {Key | null}
 */
export function parseKey(text) {
  const m = /^\s*([a-g])([#b]?)\s*(\d*)\s*:\s*([a-z ]+?)\s*$/i.exec(String(text ?? ''))
  if (!m) return null
  const mode = m[4].toLowerCase().replace(/\s+/g, ' ')
  const intervals = MODES[mode]
  if (!intervals) return null
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0
  const root = (((LETTERS[m[1].toLowerCase()] + acc) % 12) + 12) % 12
  const name = m[1].toUpperCase() + (acc === 1 ? '#' : acc === -1 ? 'b' : '')
  return { root, flats: acc !== 1, mode, intervals, label: `${name} ${mode}` }
}

/** MIDI number of a note name such as 'Bb3', 'A#3' or 'A♯3'; NaN when it is not one. */
export function midiOf(note) {
  const m = /^([A-G])([#b♯♭]?)(-?\d+)$/i.exec(String(note ?? '').trim())
  if (!m) return NaN
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0
  return 12 * (Number(m[3]) + 1) + LETTERS[m[1].toLowerCase()] + acc
}

/** The note name of a MIDI number, flats unless the key is spelled with a sharp. */
export function nameOfMidi(midi, flats = true) {
  return (flats ? FLAT_NAMES : SHARP_NAMES)[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1)
}

const rootMidi = (/** @type {Key} */ key) => 12 * (BASE_OCTAVE + 1) + key.root

/**
 * The scale degree of a note in a key, or null when the note is not in the scale.
 * @param {string | number} note a note name ('A3', 'Bb3') or a MIDI number
 * @param {Key} key
 * @returns {number | null}
 */
export function noteToDegree(note, key) {
  const midi = typeof note === 'number' ? note : midiOf(note)
  if (!Number.isFinite(midi)) return null
  const rel = midi - rootMidi(key)
  const octave = Math.floor(rel / 12)
  const at = key.intervals.indexOf(rel - 12 * octave)
  return at < 0 ? null : octave * key.intervals.length + at
}

/** Is this MIDI note one of the key's notes? */
export const inScale = (/** @type {number} */ midi, /** @type {Key} */ key) => noteToDegree(midi, key) !== null

/**
 * The note a degree plays in a key, as a name ('Bb3').
 * @param {number} degree an integer
 * @param {Key} key
 */
export function degreeToNote(degree, key) {
  const n = key.intervals.length
  const octave = Math.floor(degree / n)
  const midi = rootMidi(key) + 12 * octave + key.intervals[degree - octave * n]
  return nameOfMidi(midi, key.flats)
}

/**
 * Put a token into the text at the caret (or over the selection), with a space after it, and a space before it
 * when it would otherwise touch the previous word.
 * @param {string} text
 * @param {number} start caret, or the start of the selection
 * @param {number} end the end of the selection (equal to start for a bare caret)
 * @param {string} token
 * @returns {{ text: string, caret: number }}
 */
export function insertAtCaret(text, start, end, token) {
  const a = Math.max(0, Math.min(start ?? text.length, text.length))
  const b = Math.max(a, Math.min(end ?? a, text.length))
  const before = text.slice(0, a)
  const after = text.slice(b)
  const lead = before && !/[\s<[(]$/.test(before) ? ' ' : ''
  const tail = after && /^\s/.test(after) ? '' : ' '
  const added = lead + token + tail
  return { text: before + added + after, caret: before.length + lead.length + token.length + 1 }
}
