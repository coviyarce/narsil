// Manifest validator (PLAN 3.4, 8.2): checks a piece against the contract and against the generated seed.
// Every printed name must be a documented Strudel name; aliases are rejected with the documented name suggested.

import { KIND_PLACEMENTS, KIND_STAGES, PIECE_FIELDS, PROP_FIELDS, NUMERIC_ONLY_PROP_FIELDS } from './schema.js'

/** @typedef {{ path: string, message: string }} Problem */

/**
 * Lookup tables over the seed: documented names and aliases.
 * @param {{ entries: any[] }} seed
 */
const indexes = new WeakMap()
export function indexSeed(seed) {
  if (indexes.has(seed)) return indexes.get(seed)
  const names = new Map()
  const aliases = new Map()
  for (const e of seed.entries) {
    names.set(e.name, e)
    for (const a of e.aliases ?? []) if (!aliases.has(a)) aliases.set(a, e)
  }
  const index = { names, aliases }
  indexes.set(seed, index)
  return index
}

/**
 * Resolve a printed name against the seed.
 * @returns {{ ok: boolean, entry?: any, message?: string }}
 */
export function resolveName(name, seed) {
  const { names, aliases } = indexSeed(seed)
  const hit = names.get(name)
  if (hit) return { ok: true, entry: hit }
  const alias = aliases.get(name)
  if (alias) return { ok: false, message: `'${name}' is an alias; use '${alias.name}'` }
  return { ok: false, message: `'${name}' is not a documented Strudel name in the seed` }
}

/** The docs path the seed offers for a name: only when the page was found (docsVerified is not false). */
export function seedDocs(name, seed) {
  const entry = indexSeed(seed).names.get(name)
  return entry && entry.docs && entry.docsVerified !== false ? entry.docs : undefined
}

/**
 * A copy of the piece with `docs` filled from the seed wherever the piece omits it (function pieces and every
 * module property with a `method`). Never overwrites what the piece says.
 */
export function fillDocs(piece, seed) {
  const out = { ...piece }
  if (!out.docs && typeof out.fn === 'string') {
    const d = seedDocs(out.fn, seed)
    if (d) out.docs = d
  }
  if (Array.isArray(piece.props)) {
    out.props = piece.props.map((p) => {
      if (p && !p.docs && typeof p.method === 'string') {
        const d = seedDocs(p.method, seed)
        if (d) return { ...p, docs: d }
      }
      return p
    })
  }
  return out
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

function checkFields(obj, fields, base, out, extra = {}) {
  for (const key of Object.keys(obj)) {
    if (!(key in fields)) out.push({ path: join(base, key), message: `unknown field '${key}'` })
  }
  for (const [key, [required, check]] of Object.entries(fields)) {
    if (obj[key] === undefined) {
      if (required) out.push({ path: join(base, key), message: 'is required' })
      continue
    }
    const msg = check(obj[key])
    if (msg) out.push({ path: join(base, key), message: msg })
  }
}

const join = (base, key) => (base ? `${base}.${key}` : key)

function checkProp(piece, p, i, seed, out) {
  const base = `props[${i}]`
  if (!isObj(p)) return out.push({ path: base, message: 'must be an object' })
  const before = out.length
  checkFields(p, PROP_FIELDS, base, out)
  if (out.length > before) return // structural problems first; the semantic checks assume valid fields

  const here = (k) => `${base}.${k}`
  const isNum = p.type === 'number'

  // Method: modules print one documented method per property; other forms never have one.
  if (piece.form === 'group') {
    if (p.method === undefined) out.push({ path: here('method'), message: 'is required in a module (form "group")' })
    else if (!resolveName(p.method, seed).ok) {
      out.push({ path: here('method'), message: resolveName(p.method, seed).message })
    }
  } else if (p.method !== undefined) {
    out.push({ path: here('method'), message: `only a module (form "group") has methods; this piece is form "${piece.form}"` })
  }

  // Docs: required for every module method (the piece's own, or the seed's when the piece omits it).
  if (piece.form === 'group' && typeof p.method === 'string' && resolveName(p.method, seed).ok && !p.docs && !seedDocs(p.method, seed)) {
    out.push({ path: here('docs'), message: `missing; the seed has no verified docs link for '${p.method}', write one` })
  }

  // Numbers: only they carry range, step, curve, unit and live.
  if (!isNum) {
    for (const k of NUMERIC_ONLY_PROP_FIELDS) {
      if (p[k] !== undefined) out.push({ path: here(k), message: `only a number property has '${k}'; this one is '${p.type}'` })
    }
  } else {
    if (p.min !== undefined && p.max !== undefined && p.min >= p.max) {
      out.push({ path: here('max'), message: `max (${p.max}) must be above min (${p.min})` })
    }
    if (p.default !== undefined) {
      if (typeof p.default !== 'number' || !Number.isFinite(p.default)) {
        out.push({ path: here('default'), message: 'must be a number' })
      } else {
        if (p.min !== undefined && p.default < p.min) out.push({ path: here('default'), message: `${p.default} is below min ${p.min}` })
        if (p.max !== undefined && p.default > p.max) out.push({ path: here('default'), message: `${p.default} is above max ${p.max}` })
      }
    }
    if (p.curve === 'log' && !(p.min > 0)) out.push({ path: here('curve'), message: "a 'log' curve needs min above 0" })
    if (p.live && (p.min === undefined || p.max === undefined)) {
      out.push({ path: here('live'), message: 'a live number needs min and max (it prints slider(v, min, max))' })
    }
  }

  // Enums need options and a default that is one of them.
  if (p.type === 'enum') {
    if (!p.options) out.push({ path: here('options'), message: 'an enum needs options' })
    else if (p.default !== undefined) {
      const values = p.options.map((o) => (isObj(o) ? o.value : o))
      if (!values.includes(p.default)) out.push({ path: here('default'), message: `${JSON.stringify(p.default)} is not one of the options` })
    }
  } else if (p.options !== undefined && p.type !== 'sound' && p.type !== 'kit' && p.type !== 'scale') {
    out.push({ path: here('options'), message: `only an enum, sound, kit or scale has options; this one is '${p.type}'` })
  }
}

/**
 * Validate one piece against the contract and the seed.
 * @param {any} piece
 * @param {{ entries: any[] }} seed
 * @param {{ ids?: Set<string> }} [ctx] pass a shared set to catch duplicate ids across pieces
 * @returns {Problem[]}
 */
export function validatePiece(piece, seed, ctx = {}) {
  /** @type {Problem[]} */
  const out = []
  if (!isObj(piece)) return [{ path: '', message: 'a piece must be an object' }]

  const before = out.length
  checkFields(piece, PIECE_FIELDS, '', out)
  const structural = out.length > before

  if (typeof piece.id === 'string') {
    if (ctx.ids) {
      if (ctx.ids.has(piece.id)) out.push({ path: 'id', message: `duplicate id '${piece.id}'` })
      ctx.ids.add(piece.id)
    }
  }
  if (structural) return out

  // Function name.
  if (piece.form === 'group') {
    if (piece.fn !== undefined) out.push({ path: 'fn', message: 'a module (form "group") has no fn; its properties carry the methods' })
    if (piece.props.length === 0) out.push({ path: 'props', message: 'a module needs at least one property' })
  } else {
    if (piece.fn === undefined) out.push({ path: 'fn', message: `form "${piece.form}" needs the documented function name` })
    else {
      const r = resolveName(piece.fn, seed)
      if (!r.ok) out.push({ path: 'fn', message: r.message })
      else if (!piece.docs && !seedDocs(piece.fn, seed)) {
        out.push({ path: 'docs', message: `missing; the seed has no verified docs link for '${piece.fn}', write one` })
      }
    }
  }
  if (piece.head && piece.form !== 'group') out.push({ path: 'head', message: 'only a module (form "group") can be a head' })
  if (piece.head && piece.stage !== 0) out.push({ path: 'head', message: 'a head belongs at stage 0' })

  // Aliases: never the documented name of something else, never empty duplicates.
  if (piece.aliases) {
    const { names } = indexSeed(seed)
    piece.aliases.forEach((a, i) => {
      if (names.has(a) && a !== piece.fn) out.push({ path: `aliases[${i}]`, message: `'${a}' is a documented name of its own; it cannot be an alias` })
    })
    if (new Set(piece.aliases).size !== piece.aliases.length) out.push({ path: 'aliases', message: 'has duplicates' })
    if (piece.form === 'group') out.push({ path: 'aliases', message: 'a module has no aliases; its properties print methods' })
  }

  // Kind, stage and placement agree.
  if (!KIND_STAGES[piece.kind].includes(piece.stage)) {
    out.push({ path: 'stage', message: `kind '${piece.kind}' sits at stage ${KIND_STAGES[piece.kind].join(' or ')}, not ${piece.stage}` })
  }
  if (!KIND_PLACEMENTS[piece.kind].includes(piece.placement)) {
    out.push({ path: 'placement', message: `kind '${piece.kind}' cannot use placement '${piece.placement}'` })
  }
  if (piece.placement === 'new-track' && piece.stage !== 0) {
    out.push({ path: 'placement', message: "'new-track' starts a chain, so stage must be 0" })
  }
  if (piece.kind === 'container' && !(piece.accepts && piece.accepts.length)) {
    out.push({ path: 'accepts', message: 'a container must say what it accepts' })
  } else if (piece.kind !== 'container' && piece.accepts && !piece.props.some((p) => p?.type === 'chain' || p?.type === 'chains')) {
    out.push({ path: 'accepts', message: "only a container or a piece with a 'chain' property accepts other pieces" })
  }

  // Properties.
  const seen = new Set()
  piece.props.forEach((p, i) => {
    checkProp(piece, p, i, seed, out)
    if (isObj(p) && typeof p.name === 'string') {
      if (seen.has(p.name)) out.push({ path: `props[${i}].name`, message: `duplicate property name '${p.name}'` })
      seen.add(p.name)
    }
  })
  const xy = piece.props.filter((p) => isObj(p) && p.xy)
  for (const p of xy) {
    const mate = xy.find((q) => q !== p && q.xy !== p.xy)
    if (!mate) out.push({ path: `props[${piece.props.indexOf(p)}].xy`, message: `'${p.name}' has no partner with xy '${p.xy === 'x' ? 'y' : 'x'}'` })
  }
  if (piece.macros) {
    piece.macros.forEach((m, i) => {
      if (!seen.has(m)) out.push({ path: `macros[${i}]`, message: `'${m}' is not a property of this piece` })
    })
  }

  // Docs for function pieces whose own docs were given must still look like a path (checked above); example text.
  if (typeof piece.example === 'string' && piece.example.trim() === '') out.push({ path: 'example', message: 'must not be empty' })
  return out
}

/**
 * Validate many pieces, with duplicate-id detection across them. Each path is prefixed with its source label.
 * @param {{ source: string, pieces: any[] }[]} files
 * @returns {Problem[]}
 */
export function validateFiles(files, seed) {
  const ids = new Set()
  const out = []
  for (const { source, pieces } of files) {
    if (!Array.isArray(pieces)) {
      out.push({ path: source, message: 'must default-export an array of pieces' })
      continue
    }
    pieces.forEach((piece, n) => {
      const label = pieces.length > 1 ? `${source}[${n}]` : source
      for (const pr of validatePiece(piece, seed, { ids })) {
        out.push({ path: pr.path ? `${label} > ${pr.path}` : label, message: pr.message })
      }
    })
  }
  return out
}

/** One line per problem: `pieces/filter.js > props[2].method: 'lpd' is an alias; use 'lpdecay'`. */
export function formatProblems(problems) {
  return problems.map((p) => `${p.path}: ${p.message}`).join('\n')
}
