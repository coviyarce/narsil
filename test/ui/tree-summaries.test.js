import { describe, expect, it } from 'vitest'
import manifest from '../../src/core/manifest/index.js'
import { createPiece } from '../../src/core/tree/index.js'
import { formatNumber, summarizeFree, summarizePiece } from '../../src/components/tree/summaries.js'
import { PIECE_ICONS } from '../../src/components/tree/icons.js'

const piece = (id, props = {}) => ({ ...createPiece(manifest, id), props: { ...createPiece(manifest, id).props, ...props } })

describe('tree summaries', () => {
  it('writes a piece as its macros: "cutoff 800 Hz · resonance 1"', () => {
    expect(summarizePiece(piece('filter'), manifest)).toBe('cutoff 800 Hz · resonance 1')
  })

  it('marks a live number and reads Hz from 1000 as kHz', () => {
    const f = piece('filter', { cutoff: { t: 'live', v: 2400, min: 20, max: 20000 }, envelope: { t: 'live', v: 7.4, min: -9, max: 9 } })
    expect(summarizePiece({ ...f, props: { ...f.props, resonance: undefined } }, manifest)).toBe('cutoff 2.4 kHz live · resonance 1')
    expect(summarizePiece(piece('filter', { cutoff: { t: 'num', v: 100 } }), manifest)).toMatch(/^cutoff 100 Hz/)
  })

  it('reads patterns, kits and scales as words, never as code', () => {
    expect(summarizePiece(piece('notes'), manifest)).toBe('key g minor · notes 0 2 4 7')
    const drum = summarizePiece(piece('drum'), manifest)
    expect(drum).not.toMatch(/[{}"]/)
  })

  it('has a summary for every piece in the manifest, with no object in it', () => {
    for (const p of manifest.pieces) {
      const s = summarizePiece(createPiece(manifest, p.id), manifest)
      expect(s, p.id).not.toMatch(/\[object|undefined|NaN/)
      expect(s.split(' · ').length, p.id).toBeLessThanOrEqual(2)
    }
  })

  it('has an icon for every piece of the manifest', () => {
    for (const p of manifest.pieces) expect(PIECE_ICONS[p.icon], `${p.id}: ${p.icon}`).toBeDefined()
  })

  it('formats numbers and the free Master and Voice properties', () => {
    expect(formatNumber(7.4)).toBe('7.4')
    expect(formatNumber(0.33333)).toBe('0.33')
    expect(formatNumber(1.5, 's')).toBe('1.5 s')
    expect(summarizeFree({ djf: { t: 'live', v: 0.5, min: 0, max: 1 } })).toBe('DJ filter 0.5 live')
  })
})
