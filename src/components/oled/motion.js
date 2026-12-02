import { onBeforeUnmount, ref } from 'vue'

/**
 * Returns a getter that follows prefers-reduced-motion. `override` (a getter) wins when it returns something other
 * than undefined; tests and the check page use it. Safe where matchMedia does not exist.
 */
export function useReducedMotion(/** @type {() => boolean | undefined} */ override = () => undefined) {
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  const system = ref(!!mq?.matches)
  const onChange = (/** @type {{ matches: boolean }} */ e) => { system.value = e.matches }
  mq?.addEventListener?.('change', onChange)
  onBeforeUnmount(() => mq?.removeEventListener?.('change', onChange))
  return () => {
    const o = override()
    return o === undefined ? system.value : o
  }
}
