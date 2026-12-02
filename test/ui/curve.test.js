import { describe, expect, it } from 'vitest'
import { POSITIONS, decimals, formatValue, knobStep, posToValue, snap, valueToPos } from '../../src/components/props/curve.js'

const cutoff = { min: 20, max: 20000, step: 1, curve: 'log', unit: 'Hz' }

describe('knob curve maths', () => {
  it('maps the ends exactly', () => {
    for (const r of [cutoff, { min: -9, max: 9, step: 0.1 }]) {
      expect(posToValue(0, r)).toBe(r.min)
      expect(posToValue(POSITIONS, r)).toBe(r.max)
      expect(valueToPos(r.min, r)).toBe(0)
      expect(valueToPos(r.max, r)).toBeCloseTo(POSITIONS, 6)
    }
  })

  it('puts the middle of 20..20000 Hz at about 632 Hz on a log curve', () => {
    expect(posToValue(500, cutoff)).toBe(632)
    expect(posToValue(500, { ...cutoff, curve: 'lin' })).toBe(10010)
  })

  it('round-trips a linear range within one step', () => {
    const r = { min: 0, max: 50, step: 0.1 }
    for (const v of [0, 0.1, 1, 12.3, 25, 49.9, 50]) {
      expect(Math.abs(posToValue(valueToPos(v, r), r) - v)).toBeLessThanOrEqual(r.step + 1e-9)
    }
  })

  it('round-trips a log range within one knob position', () => {
    for (const v of [20, 100, 800, 5000, 20000]) {
      const pos = valueToPos(v, cutoff)
      const back = posToValue(pos, cutoff)
      expect(Math.abs(back - v)).toBeLessThanOrEqual(1)
      // moving one position changes the value by under 1 percent of the log range
      expect(posToValue(Math.round(pos) + 1, cutoff) / posToValue(Math.round(pos), cutoff)).toBeLessThan(1.02)
    }
  })

  it('handles negative linear ranges', () => {
    const r = { min: -9, max: 9, step: 0.1 }
    expect(posToValue(500, r)).toBe(0)
    expect(posToValue(250, r)).toBe(-4.5)
    expect(valueToPos(-4.5, r)).toBe(250)
    expect(valueToPos(0, r)).toBe(500)
    expect(valueToPos(-100, r)).toBe(0)
  })

  it('falls back to linear when a log range reaches 0 or below', () => {
    const r = { min: 0, max: 100, step: 1, curve: 'log' }
    expect(posToValue(500, r)).toBe(50)
    expect(valueToPos(25, r)).toBe(250)
    const neg = { min: -10, max: 10, step: 1, curve: 'log' }
    expect(posToValue(750, neg)).toBe(5)
  })

  it('rounds to the step without float noise, counted from min', () => {
    expect(snap(0.30000000000000004, { min: 0, max: 1, step: 0.1 })).toBe(0.3)
    expect(snap(7.4, { min: 0, max: 100, step: 5 })).toBe(5)
    expect(snap(7.6, { min: 1, max: 100, step: 5 })).toBe(6)
    expect(snap(1000, { min: 0, max: 50, step: 1 })).toBe(50)
    expect(snap(5, { min: 0, max: 1 })).toBe(1)
  })

  it('counts decimals and prints the real value with its unit', () => {
    expect(decimals(1)).toBe(0)
    expect(decimals(0.01)).toBe(2)
    expect(decimals(1e-7)).toBe(7)
    expect(formatValue(800, cutoff)).toBe('800 Hz')
    expect(formatValue(0.2, { min: 0, max: 4, step: 0.01, unit: 's' })).toBe('0.20 s')
    expect(formatValue(-3.5, { min: -9, max: 9, step: 0.1 })).toBe('-3.5')
  })
})

describe('knobStep (keyboard step in positions)', () => {
  it('is the step share of the span for a linear range, never below 1', () => {
    expect(knobStep({ min: 0, max: 9, step: 0.1 })).toBe(12) // 11.1 positions, rounded up
    expect(knobStep({ min: 0, max: 1, step: 0.01 })).toBe(10)
    expect(knobStep({ min: 0, max: 20000, step: 1 })).toBe(1)
    expect(knobStep({ min: 0, max: 1 })).toBe(1)
  })

  it('for a log range uses the step width at the bottom of the range', () => {
    expect(knobStep({ min: 20, max: 20000, step: 1, curve: 'log' })).toBe(8)
  })

  it('moves the snapped value on every arrow key, up and down, over a whole range', () => {
    for (const r of [{ min: 0, max: 9, step: 0.1 }, { min: 0, max: 1, step: 0.01 }, { min: 20, max: 20000, step: 1, curve: 'log' }, { min: -12, max: 12, step: 0.5 }]) {
      const k = knobStep(r)
      for (let p = 0; p <= POSITIONS - k; p += 7) {
        expect(posToValue(p + k, r), `${r.min}..${r.max} at ${p} up`).toBeGreaterThan(posToValue(p, r))
      }
      for (let p = POSITIONS; p >= k; p -= 7) {
        expect(posToValue(p - k, r), `${r.min}..${r.max} at ${p} down`).toBeLessThan(posToValue(p, r))
      }
    }
  })
})
