// How a Notes pattern prints (PLAN 3.6, docs/NOTES-UX.md): numbers are degrees of the key and print as
// n("0 2 ~ 4").scale('g:minor'); as soon as one word is a note name ("bb3", "E", "f#4") the pattern prints as
// note("g3 bb3 ~ e3") and the key is not printed for that track, because note() plays the names as they are.

/** A note name word: a letter A to G, an optional sharp (#, s) or flat (b), an optional octave. */
export const NOTE_NAME = /^[a-g](?:#|b|s)?-?\d*$/i

/** Does this mini-notation hold a note name anywhere? */
export function hasNoteNames(/** @type {string} */ src) {
  return String(src ?? '')
    .split(/[^A-Za-z0-9#-]+/)
    .some((w) => w && NOTE_NAME.test(w))
}

/**
 * Does this value print with note() rather than n()? Only a plain mini-notation value can: a chain (Add, Subtract)
 * keeps n(), since its sums are degrees.
 * @param {import('../../contracts/tree').Value | undefined} value
 */
export const printsNoteNames = (value) => !!value && value.t === 'mini' && hasNoteNames(value.src)
