// One requestAnimationFrame loop shared by everything on the OLED (PLAN 3.8): the code read-out, the scope and the
// level bars subscribe to it, so there is a single frame callback however many read-outs are mounted. Each
// subscriber throttles itself (see `throttled`). The loop stops when the last subscriber leaves.

/** @type {Set<(t: number) => void>} */
const subscribers = new Set()
let handle = 0

function tick(/** @type {number} */ t) {
  handle = 0
  for (const fn of [...subscribers]) fn(t)
  if (subscribers.size) handle = globalThis.requestAnimationFrame(tick)
}

/** Call `fn(timestamp)` on every frame. Returns the function that stops it. */
export function subscribeFrame(/** @type {(t: number) => void} */ fn) {
  subscribers.add(fn)
  if (!handle) handle = globalThis.requestAnimationFrame(tick)
  return () => {
    subscribers.delete(fn)
    if (!subscribers.size && handle) {
      globalThis.cancelAnimationFrame(handle)
      handle = 0
    }
  }
}

/** Wrap `fn` so it runs at most once every `interval()` milliseconds (0 means every frame). */
export function throttled(/** @type {(t: number) => void} */ fn, /** @type {() => number} */ interval) {
  let last = -Infinity
  return (/** @type {number} */ t) => {
    const gap = interval()
    if (gap > 0 && t - last < gap) return
    last = t
    fn(t)
  }
}
