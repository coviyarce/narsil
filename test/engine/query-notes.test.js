// queryNotes: the expression reader and the step sampler of src/engine/notes.js (Strudel itself only runs in the
// browser; test/app/check-roll.mjs checks the real engine), and the mock's stand-in.
import { describe, expect, it } from 'vitest'
import { createQueryNotes, parseExpr, sampleSteps } from '../../src/engine/notes.js'
import { createMockEngine, mockQueryNotes } from '../../src/engine/mock.js'

describe('parseExpr', () => {
  it('reads a quoted pattern and value methods', () => {
    expect(parseExpr('"<0 4 0 9 7>*16".sub("7").add("<7 [7 6] 5 [5 6]>")')).toEqual({
      ok: true,
      head: '<0 4 0 9 7>*16',
      calls: [
        { fn: 'sub', args: [{ t: 'mini', src: '7' }] },
        { fn: 'add', args: [{ t: 'mini', src: '<7 [7 6] 5 [5 6]>' }] }
      ]
    })
    expect(parseExpr('n("0 2").fast(2).rev()')).toEqual({ ok: true, head: '0 2', calls: [{ fn: 'fast', args: [{ t: 'num', v: 2 }] }, { fn: 'rev', args: [] }] })
  })
  it('never evaluates code: unknown methods and stray text are refused', () => {
    expect(parseExpr('"0".add("1").s("x")').ok).toBe(false)
    expect(parseExpr('"0"; alert(1)').ok).toBe(false)
    expect(parseExpr('fetch("x")').ok).toBe(false)
    expect(parseExpr('"0".constructor("x")').ok).toBe(false)
  })
})

/** A hap as Strudel makes it: whole and part spans with begin values. */
const hap = (begin, end, value, partBegin = begin) => ({ whole: { begin, end }, part: { begin: partBegin }, value })

describe('sampleSteps', () => {
  it('puts each event on the step it starts in; the earliest wins, then the highest', () => {
    const haps = [hap(0, 0.25, 1), hap(0.25, 0.5, 2), hap(0.25, 0.5, 5), hap(0.5625, 0.6, 3), hap(0.75, 1, 9, 0.8)]
    const out = sampleSteps(haps, 16, 16, (v) => v)
    expect(out[0]).toBe(1)
    expect(out[4]).toBe(5) // two at once: the higher one
    expect(out[9]).toBe(3)
    expect(out[12]).toBe(null) // only a fragment, not its onset
    expect(out.filter((x) => x !== null).length).toBe(3)
  })
})

describe('createQueryNotes on a stand-in pattern library', () => {
  // A tiny library: mini("a b c d") is a sequence; .add(k) adds a constant; n(p).scale() maps degrees to 60 + d.
  const seq = (words) => {
    const p = {
      words,
      queryArc: (a, b) => {
        const out = []
        for (let c = Math.floor(a); c < b; c++) words.forEach((w, k) => { if (w !== '~') out.push(hap(c + k / words.length, c + (k + 1) / words.length, isNaN(+w) ? w : +w)) })
        return out
      },
      add: (q) => seq(words.map((w) => (w === '~' ? w : String(+w + Number(q.words?.[0] ?? q))))),
      scale: () => ({ queryArc: (a, b) => p.queryArc(a, b).map((h) => ({ ...h, value: { note: 60 + h.value } })) })
    }
    return p
  }
  const q = createQueryNotes({ mini: (s) => seq(s.split(' ')), n: (p) => p, noteToMidi: (s) => ({ c4: 60, d4: 62 })[s] ?? NaN })
  it('samples degrees through the key and note names as they are', () => {
    const r = q('"0 ~ 2 ~".add("1")', { cycles: 1, stepsPerBar: 16, key: 'c:major' })
    expect(r.ok).toBe(true)
    expect(r.steps[0]).toBe(1)
    expect(r.midi[0]).toBe(61)
    expect(r.midi[8]).toBe(63)
    const names = q('"c4 d4"', { cycles: 2, stepsPerBar: 16, key: '' })
    expect(names.midi[0]).toBe(60)
    expect(names.midi[24]).toBe(62)
  })
  it('refuses with a reason and the right lengths', () => {
    const r = q('"0".s("x")', { cycles: 2, stepsPerBar: 16, key: 'c:major' })
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/cannot follow/)
    expect(r.midi.length).toBe(32)
  })
})

describe('the mock engine queryNotes', () => {
  it('reads plain words, alternations and constant Add and Subtract, and records the call', () => {
    const e = createMockEngine()
    const r = e.queryNotes('"0 2 4 7".add("7")', { cycles: 1, stepsPerBar: 16, key: 'g:minor' })
    expect(r.ok).toBe(true)
    expect(r.steps.filter((x) => x !== null)).toEqual([7, 9, 11, 14])
    expect(r.midi[0]).toBe(67)
    expect(e.calls.queryNotes).toHaveLength(1)
    expect(mockQueryNotes('"<0 4>"', { cycles: 2, stepsPerBar: 16, key: 'g:minor' }).midi[16]).toBe(62)
    expect(mockQueryNotes('"g3 bb3"', { cycles: 1, stepsPerBar: 16, key: '' }).midi[8]).toBe(58)
    expect(mockQueryNotes('"<0 4>*16"', { cycles: 1, stepsPerBar: 16, key: '' }).ok).toBe(false)
  })
})
