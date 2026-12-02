// Structural sharing for the node tree: a change copies only the path from the root to the changed node; every
// other subtree is shared with the previous program. In development and tests, programs are deep-frozen so that an
// in-place mutation throws instead of silently corrupting history.

const DEV = Boolean(/** @type {any} */ (import.meta).env?.DEV) || /** @type {any} */ (globalThis).process?.env?.NODE_ENV === 'test'

/** Freeze a value and everything under it (already-frozen subtrees are skipped: they were frozen whole). */
export function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.freeze(value)
  for (const v of Object.values(value)) deepFreeze(v)
  return value
}

/** Freeze in development and tests only; returns the value. */
export const freezeInDev = (value) => (DEV ? deepFreeze(value) : value)

/** Map an array, returning the same array when no item changed. */
function mapArray(arr, fn) {
  let out = null
  for (let i = 0; i < arr.length; i++) {
    const next = fn(arr[i])
    if (next !== arr[i] && !out) out = arr.slice(0, i)
    if (out) out.push(next)
  }
  return out ?? arr
}

function mapProps(props, visit) {
  let out = null
  for (const [k, v] of Object.entries(props)) {
    const next = mapValue(v, visit)
    if (next !== v) (out ??= { ...props })[k] = next
  }
  return out ?? props
}

function mapValue(v, visit) {
  if (!v) return v
  if (v.t === 'chain') {
    const c = mapNode(v.chain, visit)
    return c === v.chain ? v : { ...v, chain: c }
  }
  if (v.t === 'chains') {
    const cs = mapArray(v.chains, (c) => mapNode(c, visit))
    return cs === v.chains ? v : { ...v, chains: cs }
  }
  return v
}

/** Rebuild a node bottom-up with `visit` (node => node); unchanged subtrees keep their identity. */
export function mapNode(node, visit) {
  let n = node
  switch (node.type) {
    case 'program': {
      const children = mapArray(node.children, (c) => mapNode(c, visit))
      const voice = mapNode(node.voice, visit)
      if (children !== node.children || voice !== node.voice) n = { ...node, children, voice }
      break
    }
    case 'track': {
      const chain = mapNode(node.chain, visit)
      if (chain !== node.chain) n = { ...node, chain }
      break
    }
    case 'chain': {
      const head = mapNode(node.head, visit)
      const links = mapArray(node.links, (l) => mapNode(l, visit))
      if (head !== node.head || links !== node.links) n = { ...node, head, links }
      break
    }
    case 'piece':
    case 'master':
    case 'voice': {
      const props = mapProps(node.props, visit)
      if (props !== node.props) n = { ...node, props }
      break
    }
    case 'literal': {
      const value = mapValue(node.value, visit)
      if (value !== node.value) n = { ...node, value }
      break
    }
    default:
      break
  }
  return visit(n)
}

/** Replace one node (found by id) with fn(node); everything off its path is shared. */
export function updateNode(program, id, fn) {
  return mapNode(program, (n) => (n.id === id ? fn(n) : n))
}
