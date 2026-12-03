// The piano-roll model (src/components/editor/rollModel.js): reading, the text line, flattening and storing.
import { describe, expect, it } from 'vitest'
import {
  emptyRoll, exprOf, lineText, nameOf, parseKey, parseLine, readDirect, readWord, rollFromQuery, rowsFor, setBars,
  setStep, toValue, toggleStep
} from '../../src/components/editor/rollModel.js'
import { manifest } from '../../src/core/manifest/index.js'

const G = parseKey('g:minor')
const D = parseKey('d:major')
const bar = (...words) => [...words, ...new Array(16 - words.length).fill(null)]

describe('words', () => {
  it('reads rests, degrees and note names in any case, with or without an octave', () => {
    expect(readWord('~', G)).toEqual({ rest: true })
    expect(readWord('0', G)).toEqual({ midi: 55 }) // G3
    expect(readWord('2', G)).toEqual({ midi: 58 }) // Bb3
    expect(readWord('-1', G)).toEqual({ midi: 53 }) // F3
    expect(readWord('7', G)).toEqual({ midi: 67 }) // G4
    expect(readWord('bb3', G)).toEqual({ midi: 58 })
    expect(readWord('Bb3', G)).toEqual({ midi: 58 })
    expect(readWord('A#3', G)).toEqual({ midi: 58 })
    expect(readWord('C', G, 58)).toEqual({ midi: 60 }) // the C nearest Bb3
    expect(readWord('db', G, 60)).toEqual({ midi: 61 })
    expect(readWord('e', G, 55)).toEqual({ midi: 52 }) // E3 is nearer G3 than E4
  })
  it('says why a word is not a note', () => {
    expect(readWord('h7', G).reason).toMatch(/not a note name/)
    expect(readWord('0*2', G).reason).toMatch(/repeats/)
    expect(readWord('[0', G).reason).toMatch(/group/)
    expect(readWord('0,2', G).reason).toMatch(/several notes/)
    expect(readWord('3', null).reason).toMatch(/no key/)
  })
})

describe('reading a stored pattern', () => {
  it('spreads 1, 2, 4, 8 or 16 words over the 16 steps of a bar', () => {
    expect(readDirect('0 2 4 7', G)).toEqual({ ok: true, roll: { bars: 1, cells: [55, null, null, null, 58, null, null, null, 62, null, null, null, 67, null, null, null] } })
    expect(readDirect('g3 ~', G).roll.cells[0]).toBe(55)
    expect(readDirect('<[0 ~ ~ ~] [2 ~ ~ ~]>', G).roll.bars).toBe(2)
  })
  it('refuses what is not plain, so the roll asks the engine instead', () => {
    expect(readDirect('<0 4 0 9 7>*16', G).ok).toBe(false)
    expect(readDirect('0 2 4', G).ok).toBe(false) // 3 steps do not divide 16
  })
  it('writes the expression of an Add and Subtract chain for queryNotes', () => {
    const value = {
      t: 'chain',
      chain: {
        type: 'chain', id: 'c', head: { type: 'literal', id: 'l', value: { t: 'mini', src: '<0 4 0 9 7>*16' } },
        links: [
          { type: 'piece', id: 's', piece: 'subtract', props: {} },
          { type: 'piece', id: 'a', piece: 'add', props: { amount: { t: 'mini', src: '<7 [7 6] 5 [5 6]>' } } }
        ]
      }
    }
    expect(exprOf(value, manifest, '0')).toBe('"<0 4 0 9 7>*16".sub("7").add("<7 [7 6] 5 [5 6]>")')
    expect(exprOf({ t: 'mini', src: '0 2' }, manifest, '0')).toBe('"0 2"')
    expect(exprOf(undefined, manifest, '0 2 4 7')).toBe('"0 2 4 7"')
  })
})

describe('flattening a queried pattern', () => {
  it('finds the shortest loop that repeats', () => {
    const one = bar(55, 58)
    const { roll, truncated } = rollFromQuery([...one, ...one, ...one, ...one])
    expect(roll.bars).toBe(1)
    expect(truncated).toBe(false)
    const two = [...bar(55), ...bar(58)]
    expect(rollFromQuery([...two, ...two]).roll.bars).toBe(2)
  })
  it('keeps the first 8 bars of a longer loop and says so', () => {
    const cells = Array.from({ length: 16 * 16 }, (_, i) => (i % 16 === 0 ? 40 + Math.floor(i / 16) : null))
    const r = rollFromQuery(cells)
    expect(r.roll.bars).toBe(8)
    expect(r.truncated).toBe(true)
  })
})

describe('storing: degrees when every note is in the key, note names otherwise', () => {
  it('prints degrees in key', () => {
    expect(toValue({ bars: 1, cells: bar(55, 58, null, 62) }, G)).toEqual({ t: 'mini', src: '0 2 ~ 4 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~' })
  })
  it('prints note names as soon as one note is out of key, spelled for the key', () => {
    expect(toValue({ bars: 1, cells: bar(55, 58, 52) }, G).src).toBe('g3 bb3 e3 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~')
    expect(toValue({ bars: 1, cells: bar(61) }, G).src.startsWith('db4')).toBe(true)
    expect(toValue({ bars: 1, cells: bar(54, 63) }, D).src.startsWith('f#3 d#4')).toBe(true)
  })
  it('writes several bars as <[…] […]>', () => {
    expect(toValue({ bars: 2, cells: [...bar(55), ...bar(58)] }, G).src).toBe(`<[0${' ~'.repeat(15)}] [2${' ~'.repeat(15)}]>`)
  })
  it('round-trips through readDirect', () => {
    const roll = { bars: 2, cells: [...bar(55, 52, null, 67), ...bar(null, 58)] }
    expect(readDirect(toValue(roll, G).src, G)).toEqual({ ok: true, roll })
  })
})

describe('the text line', () => {
  it('shows note names, bars split by |', () => {
    expect(lineText({ bars: 2, cells: [...bar(55, 58), ...bar(62)] }, G)).toBe(`G3 Bb3${' ~'.repeat(14)} | D4${' ~'.repeat(15)}`)
  })
  it('reads names, degrees and rests, one per step, and fills the bar with rests', () => {
    const r = parseLine('g3 bb3 d4 ~ f4', G)
    expect(r.ok && r.roll.cells).toEqual(bar(55, 58, 62, null, 65))
    expect(parseLine('0 2 4', G).roll.cells.slice(0, 3)).toEqual([55, 58, 62])
    expect(parseLine('G3 | D4', G).roll).toEqual({ bars: 2, cells: [...bar(55), ...bar(62)] })
    expect(parseLine(Array(20).fill('0').join(' '), G).roll.bars).toBe(2) // 16 a bar, then the next
  })
  it('lists every bad word with its reason', () => {
    const r = parseLine('g3 x9 ~ 0*2', G)
    expect(r.ok).toBe(false)
    expect(r.problems.map((p) => p.word)).toEqual(['x9', '0*2'])
  })
})

describe('edits and rows', () => {
  it('setStep, toggleStep and setBars', () => {
    const r = emptyRoll()
    const a = setStep(r, 3, 60)
    expect(a.cells[3]).toBe(60)
    expect(toggleStep(a, 3, 60).cells[3]).toBe(null)
    expect(toggleStep(a, 3, 62).cells[3]).toBe(62)
    expect(setBars(a, 2).cells[19]).toBe(60) // new bars repeat the loop
  })
  it('rows run C6 down to C3, chromatic, marking the key', () => {
    const rows = rowsFor(emptyRoll(), G)
    expect(rows[0].label).toBe('C6')
    expect(rows.at(-1).label).toBe('C3')
    expect(rows.length).toBe(37)
    expect(rows.find((r) => r.midi === 58)).toMatchObject({ label: 'Bb3', inKey: true })
    expect(rows.find((r) => r.midi === 59)).toMatchObject({ label: 'B3', inKey: false })
    expect(rows.find((r) => r.midi === 55).root).toBe(true)
    expect(rowsFor({ bars: 1, cells: bar(40) }, G).at(-1).midi).toBe(40) // widened for a low note
    expect(nameOf(61, D)).toBe('C#4')
  })
})
