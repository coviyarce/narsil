import { describe, expect, it } from 'vitest'
import {
  emptyModel, flattenChain, parseNotes, playheadStep, printNotes, resizeBars, resizeSteps, rowsFor, setCell, toggleCell
} from '../../src/components/notes/notesModel.js'
import { parseKey } from '../../src/components/props/degrees.js'

// 20 fixtures: source text -> model -> the same text back.
const FIXTURES = [
  ['0 2 4 7', { bars: 1, perBar: 4 }],
  ['0 ~ 3 ~ 7 ~ 5 ~', { bars: 1, perBar: 8 }],
  ['0 ~ ~ ~ 2 ~ ~ ~ 4 ~ ~ ~ 7 ~ ~ ~', { bars: 1, perBar: 16 }],
  ['~ ~ ~ ~', { bars: 1, perBar: 4 }],
  ['0', { bars: 1, perBar: 1 }],
  ['-3 -1 0 2', { bars: 1, perBar: 4 }],
  ['12 ~ 14 ~', { bars: 1, perBar: 4 }],
  ['0 0 0 0 0 0 0 0', { bars: 1, perBar: 8 }],
  ['~ 7', { bars: 1, perBar: 2 }],
  ['<[0 2 4 7] [3 5 7 9]>', { bars: 2, perBar: 4 }],
  ['<[0 ~ 3 ~] [2 ~ 5 ~] [4 ~ 7 ~] [~ ~ ~ ~]>', { bars: 4, perBar: 4 }],
  ['<[0 ~ ~ ~ 2 ~ ~ ~ 4 ~ ~ ~ 7 ~ ~ ~] [7 ~ ~ ~ 4 ~ ~ ~ 2 ~ ~ ~ 0 ~ ~ ~]>', { bars: 2, perBar: 16 }],
  ['<0 4>', { bars: 2, perBar: 1 }],
  ['<0 ~ 5 3>', { bars: 4, perBar: 1 }],
  ['<[-2 0] [1 3]>', { bars: 2, perBar: 2 }],
  ['<[0] [2]>', null],
  ['0 2 4 7 9 11 13 14', { bars: 1, perBar: 8 }],
  ['~ ~ ~ ~ ~ ~ ~ 3', { bars: 1, perBar: 8 }],
  ['<[0 1 2 3 4 5 6 7] [7 6 5 4 3 2 1 0]>', { bars: 2, perBar: 8 }],
  ['5 ~ 5 ~ 5 ~ 5 ~', { bars: 1, perBar: 8 }]
]

describe('notesModel: grid and mini-notation round trip', () => {
  for (const [src, shape] of FIXTURES) {
    it(`reads and prints ${src}`, () => {
      const r = parseNotes(src)
      expect(r.ok).toBe(true)
      if (shape) expect(r.model).toMatchObject(shape)
      expect(r.model.cells).toHaveLength(r.model.bars * r.model.perBar)
      // "<[0] [2]>" prints in its shortest form, "<0 2>", which reads back the same model.
      const text = printNotes(r.model)
      expect(parseNotes(text).model).toEqual(r.model)
      if (src !== '<[0] [2]>') expect(text).toBe(src)
    })
  }

  it('reads a rest as null and a degree as a number', () => {
    expect(parseNotes('0 ~ 3 -').model.cells).toEqual([0, null, 3, null])
  })

  it('accepts one bar in brackets', () => {
    expect(parseNotes('[0 2 4 7]').model).toEqual({ bars: 1, perBar: 4, cells: [0, 2, 4, 7] })
  })

  it.each([
    ['0*2 3', 'repeats'],
    ['0 [2 3] 4', 'nests'],
    ['0 2!2', 'repeats'],
    ['0@3 2', 'repeats'],
    ['0,2,4', 'at once'],
    ['c3 e3', 'note name'],
    ['0.5 2', 'whole number'],
    ['<0 2>*2', ''],
    ['<[0 2] [3]>', 'different numbers of steps'],
    ['<[0 2] 3>', 'must be a [group]'],
    ['0 <2 3> 7', 'nests'],
    ['', 'empty'],
    ['0 ? 2', '']
  ])('refuses %j with a reason', (src, word) => {
    const r = parseNotes(src)
    expect(r.ok).toBe(false)
    expect(r.reason.length).toBeGreaterThan(5)
    if (word) expect(r.reason).toContain(word)
  })

  it('refuses more bars or steps than the grid shows', () => {
    expect(parseNotes(Array.from({ length: 33 }, () => 0).join(' ')).ok).toBe(false)
    expect(parseNotes(`<${Array.from({ length: 9 }, () => '[0 1]').join(' ')}>`).ok).toBe(false)
  })
})

describe('notesModel: editing', () => {
  const m = { bars: 1, perBar: 4, cells: [0, null, 3, null] }
  it('sets, clears and toggles a step', () => {
    expect(setCell(m, 1, 5).cells).toEqual([0, 5, 3, null])
    expect(setCell(m, 0, null).cells).toEqual([null, null, 3, null])
    expect(toggleCell(m, 2, 3).cells).toEqual([0, null, null, null])
    expect(toggleCell(m, 2, 4).cells).toEqual([0, null, 4, null])
    expect(setCell(m, 9, 1)).toBe(m)
  })
  it('does not mutate', () => {
    setCell(m, 1, 5)
    expect(m.cells).toEqual([0, null, 3, null])
  })
  it('changes the bars: new bars are rests, fewer bars drop the last', () => {
    const two = resizeBars(m, 2)
    expect(two.cells).toEqual([0, null, 3, null, null, null, null, null])
    expect(printNotes(two)).toBe('<[0 ~ 3 ~] [~ ~ ~ ~]>')
    expect(resizeBars(two, 1).cells).toEqual(m.cells)
  })
  it('goes finer and coarser without moving a note off its place', () => {
    const fine = resizeSteps(m, 16)
    expect(fine.ok).toBe(true)
    expect(printNotes(fine.model)).toBe('0 ~ ~ ~ ~ ~ ~ ~ 3 ~ ~ ~ ~ ~ ~ ~')
    expect(resizeSteps(fine.model, 4).model).toEqual(m)
    expect(resizeSteps({ bars: 1, perBar: 4, cells: [0, 1, null, null] }, 2).ok).toBe(false)
  })
  it('finds the step a playhead is on', () => {
    expect(playheadStep(0, 16)).toBe(0)
    expect(playheadStep(15, 16)).toBe(15)
    expect(playheadStep(8, 4)).toBe(2)
    expect(playheadStep(15, 4)).toBe(3)
    expect(playheadStep(-1, 16)).toBe(-1)
  })
  it('makes a model of rests', () => {
    expect(printNotes(emptyModel(1, 4))).toBe('~ ~ ~ ~')
  })
})

describe('notesModel: rows', () => {
  const g = parseKey('g:minor')
  it('lists the notes of the key from C3 to C5, highest first, named', () => {
    const rows = rowsFor(g, [], false)
    expect(rows.every((r) => r.inKey)).toBe(true)
    expect(rows[0].label).toBe('C5')
    expect(rows.at(-1).label).toBe('C3')
    expect(rows.map((r) => r.label)).toContain('Bb3')
    expect(rows.find((r) => r.root).label).toMatch(/^G/)
  })
  it('re-labels the rows when the key changes', () => {
    const d = parseKey('d:major')
    const names = (k) => rowsFor(k, [], false).map((r) => r.label)
    expect(names(g)).not.toEqual(names(d))
    expect(names(d)).toContain('F#3')
    expect(names(g)).toContain('Eb3')
    expect(rowsFor(d, [0], false).find((r) => r.degree === 0).label).toBe('D3')
  })
  it('shows every note on request, the ones outside the key with no degree', () => {
    const all = rowsFor(g, [], true)
    expect(all).toHaveLength(25)
    expect(all.filter((r) => !r.inKey).every((r) => r.degree === null)).toBe(true)
  })
  it('widens the range to hold the notes the pattern uses', () => {
    const rows = rowsFor(g, [14, -10], false)
    expect(rows[0].degree).toBeGreaterThanOrEqual(14)
    expect(rows.at(-1).degree).toBeLessThanOrEqual(-10)
  })
  it('falls back to plain degrees without a key', () => {
    const rows = rowsFor(null, [0, 2], false)
    expect(rows.find((r) => r.degree === 0).label).toBe('Note 0')
  })
})

describe('notesModel: flattening Add and Subtract chains', () => {
  const chain = (head, ...links) => ({
    t: 'chain',
    chain: { head: { type: 'literal', value: { t: 'mini', src: head } }, links: links.map(([piece, amount]) => ({ type: 'piece', piece, props: { amount: { t: 'mini', src: amount } } })) }
  })
  it('adds a number to every note and keeps the rests', () => {
    expect(flattenChain(chain('0 ~ 2 ~', ['add', '7'])).model.cells).toEqual([7, null, 9, null])
  })
  it('subtracts', () => {
    expect(flattenChain(chain('7 9', ['subtract', '7'])).model.cells).toEqual([0, 2])
  })
  it('gives a bar for each amount of <7 5>', () => {
    const r = flattenChain(chain('0 2 4 7', ['add', '<7 5>']))
    expect(printNotes(r.model)).toBe('<[7 9 11 14] [5 7 9 12]>')
  })
  it('adds step by step when the amount has as many steps', () => {
    expect(flattenChain(chain('0 2 4 7', ['add', '1 ~ 3 4'])).model.cells).toEqual([1, null, 7, 11])
  })
  it('chains several pieces in order', () => {
    expect(flattenChain(chain('0 2', ['add', '7'], ['subtract', '1'])).model.cells).toEqual([6, 8])
  })
  it('refuses amounts that do not line up, other pieces and nested values', () => {
    expect(flattenChain(chain('0 2 4 7', ['add', '1 2'])).ok).toBe(false)
    expect(flattenChain(chain('0 2 4 7', ['faster', '2'])).ok).toBe(false)
    expect(flattenChain(chain('0*2 4', ['add', '1'])).ok).toBe(false)
    expect(flattenChain(chain('0 2', ['add', '2*2'])).reason).toContain('amount')
    expect(flattenChain({ t: 'mini', src: '0' }).ok).toBe(false)
  })
})
