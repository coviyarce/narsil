import { afterEach, describe, expect, it, vi } from 'vitest'
import { docsUrl, pickDocsBase, resetDocsBase } from '../../src/core/manifest/docs.js'

afterEach(() => resetDocsBase())

describe('docsUrl', () => {
  it('builds links on either base', () => {
    expect(docsUrl('/learn/effects/#lpf', 'https://varda.covilabs.com')).toBe('https://varda.covilabs.com/learn/effects/#lpf')
    expect(docsUrl('/learn/effects/#lpf', 'https://strudel.cc')).toBe('https://strudel.cc/learn/effects/#lpf')
    expect(docsUrl('/reference/#s')).toBe('https://strudel.cc/reference/#s')
  })
})

describe('pickDocsBase', () => {
  it('picks Varda when it answers, and caches the answer', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ type: 'opaque' })
    expect(await pickDocsBase({ fetchImpl })).toBe('https://varda.covilabs.com')
    expect(await pickDocsBase({ fetchImpl })).toBe('https://varda.covilabs.com')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('falls back to strudel.cc on failure or timeout', async () => {
    expect(await pickDocsBase({ fetchImpl: vi.fn().mockRejectedValue(new Error('down')) })).toBe('https://strudel.cc')
    resetDocsBase()
    expect(await pickDocsBase({ timeoutMs: 20, fetchImpl: () => new Promise(() => {}) })).toBe('https://strudel.cc')
  })
})
