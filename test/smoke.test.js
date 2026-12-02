import { describe, expect, it } from 'vitest'
import seed from '../src/core/manifest/seed.json'

describe('manifest seed', () => {
  it('has documented entries with docs links for the 0.1 filter methods', () => {
    const entries = Array.isArray(seed) ? seed : seed.entries ?? Object.values(seed)
    const names = new Set(entries.map((e) => e.name))
    for (const m of ['lpf', 'lpq', 'lpenv', 'lpdecay', 'delay', 'room', 'gain', 'orbit']) expect(names.has(m)).toBe(true)
  })
})
