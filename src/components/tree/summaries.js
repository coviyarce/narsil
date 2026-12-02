// One-line row summaries for the tree (PLAN 4.1): "Filter · cutoff 800 Hz · depth 7.4 live".
// The piece name is the row's own text; the summary is the part after it: up to two properties, the macros first
// (the ones the Rack strip shows as knobs), then the primary ones, then the first ones. Pure functions.

/** @typedef {import('../../contracts/manifest').Manifest} Manifest */
/** @typedef {import('../../contracts/manifest').Prop} Prop */

const MAX_TEXT = 24
const SHOWN = 2

/** Property types that are shown by the rows below them or by other controls, never inline. */
const SKIP_TYPES = new Set(['chain', 'chains', 'trackref', 'fn'])

const clip = (/** @type {string} */ s, max = MAX_TEXT) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s)

/** 800 -> "800", 7.4 -> "7.4", 0.3333 -> "0.33"; Hz from 1000 up reads as kHz. */
export function formatNumber(/** @type {number} */ v, /** @type {string | undefined} */ unit = undefined) {
  if (unit === 'Hz' && Math.abs(v) >= 1000) return `${Number((v / 1000).toFixed(2))} kHz`
  const n = Number(v.toFixed(2))
  if (!unit) return String(n)
  return unit === '%' ? `${n}%` : `${n} ${unit}`
}

/** The text for one property value; '' when there is nothing worth saying. */
export function formatProp(/** @type {Prop} */ def, /** @type {any} */ value) {
  let v = value
  if (!v && def.default !== undefined && typeof def.default !== 'object') v = { t: def.type === 'number' ? 'num' : 'name', v: def.default }
  if (!v) return ''
  const name = def.label.toLowerCase()
  switch (v.t) {
    case 'num':
      return `${name} ${formatNumber(v.v, def.unit)}`
    case 'live':
      return `${name} ${formatNumber(v.v, def.unit)} live`
    case 'name': {
      if (v.v === '') return ''
      const opt = (def.options ?? []).find((o) => (typeof o === 'object' ? o.value === v.v : o === v.v))
      const text = opt && typeof opt === 'object' ? opt.label : String(v.v)
      return `${name} ${clip(text.replace(/:/g, ' '))}`
    }
    case 'mini':
      return v.src ? `${name} ${clip(v.src)}` : ''
    case 'rhythm': {
      const on = v.steps.filter(Boolean).length
      return `${name} ${on} of ${v.steps.length} steps`
    }
    case 'raw':
      return v.src ? clip(v.src) : ''
    default:
      return ''
  }
}

/** The properties to show for a piece, in the order they are tried. */
function candidates(/** @type {any} */ piece) {
  const shown = piece.props.filter((/** @type {Prop} */ p) => !p.hidden && !SKIP_TYPES.has(p.type))
  const macros = (piece.macros ?? []).map((/** @type {string} */ n) => shown.find((/** @type {Prop} */ p) => p.name === n)).filter(Boolean)
  const primary = shown.filter((/** @type {Prop} */ p) => p.primary)
  return [...new Set([...macros, ...primary, ...shown])]
}

/** Programs are immutable, so a piece that did not change is the same object and keeps its summary. */
const cache = new WeakMap()

/** "cutoff 800 Hz · depth 7.4 live" for a piece node ('' when it has nothing to show). */
export function summarizePiece(/** @type {any} */ node, /** @type {Manifest} */ manifest) {
  let byNode = cache.get(manifest)
  if (!byNode) cache.set(manifest, (byNode = new WeakMap()))
  let text = byNode.get(node)
  if (text === undefined) byNode.set(node, (text = computePiece(node, manifest)))
  return text
}

function computePiece(/** @type {any} */ node, /** @type {Manifest} */ manifest) {
  const piece = manifest.byId(node.piece)
  if (!piece) return ''
  const parts = []
  for (const def of candidates(piece)) {
    const text = formatProp(def, node.props?.[def.name])
    if (text) parts.push(text)
    if (parts.length === SHOWN) break
  }
  return parts.join(' · ')
}

/** The summary of a Master or Voice property bag, which has no manifest piece: "DJ filter 0.5". */
const FREE_NAMES = { djf: 'DJ filter' }
export function summarizeFree(/** @type {Record<string, any>} */ props = {}) {
  return Object.entries(props)
    .filter(([, v]) => v && (v.t === 'num' || v.t === 'live'))
    .slice(0, SHOWN)
    .map(([k, v]) => `${FREE_NAMES[k] ?? k} ${formatNumber(v.v)}${v.t === 'live' ? ' live' : ''}`)
    .join(' · ')
}

/** The piece's plain name; code written by hand is just "Code". */
export const pieceLabel = (/** @type {any} */ node, /** @type {Manifest} */ manifest) =>
  node.type === 'piece' ? manifest.byId(node.piece)?.label ?? node.piece : 'Code'
