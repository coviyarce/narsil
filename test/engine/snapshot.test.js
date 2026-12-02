import { describe, it, expect } from 'vitest'
import { createSnapshot, locateError, toDisplaySpan } from '../../src/engine/snapshot.js'
import { createHapTracker } from '../../src/engine/haps.js'
import { extensionFor } from '../../src/engine/recorder.js'

// kick: s("bd*4").lpf(slider(300, 100, 900))
const code = 'kick: s("bd*4").lpf(slider(300, 100, 900))\nhats: s("hh*8")'
const at = (needle, from = 0) => code.indexOf(needle, from)
const spans = [
  { from: 0, to: 5, nodeId: 'k', kind: 'label' },
  { from: 0, to: at('\nhats'), nodeId: 'k', kind: 'function' },
  { from: at('"bd*4"'), to: at('"bd*4"') + 6, nodeId: 'p1', prop: 'pattern', kind: 'pattern' },
  { from: at('slider('), to: at('900)') + 4, nodeId: 'f1', prop: 'cutoff', kind: 'number' },
  { from: at('hats'), to: at('hats') + 5, nodeId: 'h', kind: 'label' },
  { from: at('"hh*8"'), to: at('"hh*8"') + 6, nodeId: 'p2', prop: 'pattern', kind: 'pattern' }
]
const printed = { code, spans }

describe('snapshot', () => {
  it('maps (nodeId, prop) to the slider id from the widgets', () => {
    const s = createSnapshot(printed, 1).attach({ widgets: [{ type: 'slider', from: at('300') }], miniLocations: [] })
    expect(s.sliderId('f1', 'cutoff')).toBe(`slider_${at('300')}`)
    expect(s.sliderId('f1', 'nope')).toBeUndefined()
    expect(s.unmatchedWidgets).toEqual([])
  })
  it('reports a widget no printed property holds', () => {
    const s = createSnapshot(printed, 1).attach({ widgets: [{ type: 'slider', from: 3 }] })
    expect(s.unmatchedWidgets).toEqual([3])
  })
  it('maps a mini location to its pattern span, stable across reprints', () => {
    const s = createSnapshot(printed, 1)
    const start = at('bd')
    const m = s.markFor(start, start + 2)
    expect(m.nodeId).toBe('p1')
    expect(m.offset).toBe(1)
    const shifted = [{ from: 14, to: 20, nodeId: 'p1', prop: 'pattern', kind: 'pattern' }]
    const text = s.patternText('p1', 'pattern')
    const shiftedCode = ' '.repeat(14) + '"bd*4"' + ' '.repeat(10)
    expect(toDisplaySpan(m, { code: shiftedCode, spans: shifted }, text)).toMatchObject({ from: 15, to: 17, nodeId: 'p1' })
    // the pattern text changed since evaluation: no mark
    expect(toDisplaySpan(m, { code: ' '.repeat(14) + '"sd*4"', spans: shifted }, text)).toBeNull()
    expect(s.markFor(1, 2)).toBeNull()
  })
  it('lists tracks from label spans', () => {
    expect(createSnapshot(printed, 1).trackIds).toEqual(['k', 'h'])
  })
  it('finds the node of an error', () => {
    const s = createSnapshot(printed, 1)
    expect(locateError({ pos: at('"hh') + 2 }, s)).toBe('p2')
    expect(locateError(new Error('lpf is not a function'), s)).toBe('k')
    expect(locateError(new Error('x'), s, (t) => !t.includes('hh'))).toBe('p2')
    expect(locateError(new Error('x'), s)).toBeUndefined()
  })
  it('skips pattern strings and prefers .name( matches', () => {
    // "lpf" also appears as a bare word inside a pattern string and a comment span
    const c = 's("lpf lpf")\n// lpf\nx.lpf(1)'
    const sp = [
      { from: 2, to: 11, nodeId: 'pat', prop: 'pattern', kind: 'pattern' },
      { from: 12, to: 18, nodeId: 'cm', kind: 'comment' },
      { from: 0, to: 11, nodeId: 'a', kind: 'function' },
      { from: 19, to: c.length, nodeId: 'b', kind: 'function' }
    ]
    expect(locateError(new Error('lpf is not a function'), createSnapshot({ code: c, spans: sp }, 1))).toBe('b')
  })
})

describe('hap tracker', () => {
  const ctx = { currentTime: 10, outputLatency: 0.05 }
  const hap = (b, start) => ({ whole: { begin: b }, context: { locations: [{ start, end: start + 2 }] } })
  it('lights an event for its duration, in heard time', () => {
    const h = createHapTracker(ctx)
    h.wrapOutput(() => {})(hap(0, 5), 0, 0.5, 0.5, 9.9)
    expect(h.active()).toHaveLength(1)
    expect(h.active(10.5)).toHaveLength(0)
    expect(h.active(9.8)).toHaveLength(0)
  })
  it('drops events without a time and keeps a ring', () => {
    const h = createHapTracker(ctx)
    const out = h.wrapOutput(() => {})
    out(hap(0, 1), 0, 1, 1, undefined)
    expect(h.active(0)).toHaveLength(0)
    for (let i = 0; i < 2000; i++) out(hap(i, 1), 0, 100, 1, 9 + i * 1e-4)
    expect(h.active(9.5).length).toBeLessThanOrEqual(512)
  })
  it('tags events with the generation', () => {
    const h = createHapTracker(ctx)
    h.generation = 7
    h.wrapOutput(() => {})(hap(0, 5), 0, 1, 1, 9.9)
    expect(h.active()[0].gen).toBe(7)
  })
  it('attributes events to a generation by cycle for a gated swap', () => {
    const h = createHapTracker(ctx)
    h.generation = 1
    h.switchAt(2, 8)
    const out = h.wrapOutput(() => {})
    out(hap(7, 5), 0, 1, 1, 9.9) // before the boundary: still the old pattern
    out(hap(8, 6), 0, 1, 1, 9.9)
    expect(h.active().map((a) => a.gen).sort()).toEqual([1, 2])
  })
  it('gives the cycle position of what is heard', () => {
    const h = createHapTracker({ currentTime: 11, outputLatency: 0 })
    h.wrapOutput(() => {})(hap(2, 5), 0, 1, 0.5, 10)
    expect(h.cyclePosition()).toBeCloseTo(2.5)
  })
})

describe('recorder', () => {
  it('picks the extension by mime', () => {
    expect(extensionFor('audio/webm;codecs=opus')).toBe('webm')
    expect(extensionFor('audio/ogg;codecs=opus')).toBe('ogg')
    expect(extensionFor('audio/mp4')).toBe('mp4')
  })
})
