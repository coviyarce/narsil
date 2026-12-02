import { describe, expect, it } from 'vitest'
import { degreeToNote, insertAtCaret, noteToDegree, parseKey } from '../../src/components/props/degrees.js'

const gm = parseKey('g:minor')

describe('degrees', () => {
  it('reads keys', () => {
    expect(gm.label).toBe('G minor')
    expect(parseKey('Bb:dorian').root).toBe(10)
    expect(parseKey('c#:minor pentatonic').intervals).toEqual([0, 3, 5, 7, 10])
    expect(parseKey('g:nonsense')).toBeNull()
    expect(parseKey('')).toBeNull()
  })
  it('names the degrees of g:minor', () => {
    expect(['G3', 'A3', 'Bb3', 'C4', 'D4', 'Eb4', 'F4', 'G4'].map((n) => noteToDegree(n, gm))).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(noteToDegree('A#3', gm)).toBe(2)
    expect(noteToDegree('B3', gm)).toBeNull()
    expect(noteToDegree('F3', gm)).toBe(-1)
  })
  it('turns degrees back into notes', () => {
    expect([0, 1, 2, 7, 9, -1].map((d) => degreeToNote(d, gm))).toEqual(['G3', 'A3', 'Bb3', 'G4', 'Bb4', 'F3'])
    expect(degreeToNote(2, parseKey('f#:minor'))).toBe('A3')
  })
  it('round-trips every degree', () => {
    for (const k of ['g:minor', 'c:major', 'd:minor pentatonic']) {
      const key = parseKey(k)
      for (let d = -8; d < 20; d++) expect(noteToDegree(degreeToNote(d, key), key)).toBe(d)
    }
  })
  it('inserts at the caret with a space', () => {
    expect(insertAtCaret('', 0, 0, '3')).toEqual({ text: '3 ', caret: 2 })
    expect(insertAtCaret('0 2', 3, 3, '4')).toEqual({ text: '0 2 4 ', caret: 6 })
    expect(insertAtCaret('0 2 4', 1, 1, '1')).toEqual({ text: '0 1 2 4', caret: 4 })
    expect(insertAtCaret('0 2 4', 2, 3, '5')).toEqual({ text: '0 5 4', caret: 4 })
    expect(insertAtCaret('<>', 1, 1, '3')).toEqual({ text: '<3 >', caret: 3 })
  })
})
