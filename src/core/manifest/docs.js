// Documentation links open Varda's copy of the Strudel site when it is reachable, strudel.cc otherwise (PLAN 3.4).
// The public build never probes Varda (a private mirror): it goes straight to strudel.cc.

import { PUBLIC_BUILD } from '../../app/build.js'

export const VARDA = /** @type {import('../../contracts/manifest').DocsBase} */ ('https://varda.covilabs.com')
export const STRUDEL = /** @type {import('../../contracts/manifest').DocsBase} */ ('https://strudel.cc')

/**
 * @param {string} path a documentation path and anchor such as '/learn/effects/#lpf'
 * @param {import('../../contracts/manifest').DocsBase} [base]
 * @returns {string}
 */
export function docsUrl(path, base = STRUDEL) {
  if (/^https?:\/\//.test(path)) return path
  return base + (path.startsWith('/') ? path : '/' + path)
}

/** @type {Promise<import('../../contracts/manifest').DocsBase> | null} */
let cached = null

/** Forget the cached answer (tests, or after the network changed). */
export function resetDocsBase() {
  cached = null
}

/**
 * Try Varda with a short timeout and remember the answer. Browser only: Node (and any host without `window`
 * and `fetch`) gets strudel.cc.
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch }} [opts]
 * @returns {Promise<import('../../contracts/manifest').DocsBase>}
 */
export function pickDocsBase(opts = {}) {
  const doFetch = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : null)
  if (PUBLIC_BUILD || typeof window === 'undefined' || !doFetch) return Promise.resolve(STRUDEL)
  if (cached) return cached
  const timeoutMs = opts.timeoutMs ?? 1500
  cached = (async () => {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null
    let timer
    try {
      // no-cors: Varda is another origin; an opaque response still proves it answered.
      await Promise.race([
        doFetch(VARDA + '/', { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: ctl?.signal }),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            ctl?.abort()
            reject(new Error('timeout'))
          }, timeoutMs)
        })
      ])
      return VARDA
    } catch {
      return STRUDEL
    } finally {
      clearTimeout(timer)
    }
  })()
  return cached
}
