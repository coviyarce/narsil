// Which properties a strip shows as knobs (PLAN 4.1): the snippet macro hints first, then the manifest's own
// `macros`, in chain order, numbers only, at most three.
import { snippets } from '../../core/snippets/index.js'

/** The macro hints of every snippet, without duplicates: [{ piece, prop }]. */
export const snippetHints = (() => {
  const seen = new Set()
  /** @type {{ piece: string, prop: string }[]} */
  const out = []
  for (const s of snippets) {
    for (const h of /** @type {any[]} */ (s.meta?.macros ?? [])) {
      const key = `${h.piece}.${h.prop}`
      if (!seen.has(key)) {
        seen.add(key)
        out.push({ piece: h.piece, prop: h.prop })
      }
    }
  }
  return out
})()

/** The pieces of a track in chain order (head first); raw and literal nodes are not pieces. */
export function piecesOf(/** @type {any} */ track) {
  const chain = track?.chain
  if (!chain) return []
  return [chain.head, ...chain.links].filter((n) => n && n.type === 'piece')
}

/**
 * @param {any} track
 * @param {any} manifest
 * @param {{ piece: string, prop: string }[]} [hints]
 * @param {number} [limit]
 * @returns {{ node: any, piece: any, prop: any, key: string }[]}
 */
export function macrosFor(track, manifest, hints = snippetHints, limit = 3) {
  const nodes = piecesOf(track)
  /** @type {{ node: any, piece: any, prop: any, key: string }[]} */
  const out = []
  const add = (node, name) => {
    const piece = manifest.byId(node.piece)
    const prop = piece?.props.find((p) => p.name === name)
    if (!prop || prop.type !== 'number' || prop.hidden) return
    const key = `${node.id}.${name}`
    if (out.length < limit && !out.some((m) => m.key === key)) out.push({ node, piece, prop, key })
  }
  for (const h of hints) for (const n of nodes) if (n.piece === h.piece) add(n, h.prop)
  for (const n of nodes) for (const name of manifest.byId(n.piece)?.macros ?? []) add(n, name)
  return out
}
