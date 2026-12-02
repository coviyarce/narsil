// The piece manifest (PLAN 3.3, 3.4). Collects every pieces/*.js default export (Piece[]), validates it at load
// and exposes the lookups of src/contracts/manifest.d.ts. Adding a piece never edits this file.
// Files whose name starts with "_" (the test example) are not collected.

import seed from './seed.json'
import { fillDocs, formatProblems, indexSeed, validateFiles } from './validate.js'

/** @typedef {import('../../contracts/manifest').Piece} Piece */
/** @typedef {import('../../contracts/manifest').Prop} Prop */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */

/**
 * Build a manifest from piece files. Throws one Error listing every problem, each with its path.
 * @param {{ source: string, pieces: Piece[] }[]} files source is a label such as 'pieces/filter.js'
 * @param {{ entries: any[] }} [seedData]
 * @returns {Manifest & { byMethodAll(method: string): { piece: Piece; prop?: Prop }[] }}
 */
export function createManifest(files, seedData = seed) {
  const problems = validateFiles(files, seedData)
  if (problems.length) throw new Error(`Invalid piece manifest:\n${formatProblems(problems)}`)

  const { names, aliases } = indexSeed(seedData)
  const pieces = files.flatMap((f) => f.pieces.map((p) => Object.freeze(fillDocs(p, seedData))))

  const byIdMap = new Map(pieces.map((p) => [p.id, p]))

  /** @type {Map<string, { piece: Piece; prop?: Prop }[]>} */
  const methods = new Map()
  const add = (key, hit) => {
    const list = methods.get(key)
    if (!list) methods.set(key, [hit])
    else if (!list.some((h) => h.piece === hit.piece && h.prop === hit.prop)) list.push(hit)
  }
  /** Register a documented name under itself and under every alias the seed and the piece know. */
  const register = (name, extra, hit) => {
    add(name, hit)
    for (const a of [...(names.get(name)?.aliases ?? []), ...extra]) add(a, hit)
  }
  for (const piece of pieces) {
    if (piece.fn) register(piece.fn, piece.aliases ?? [], { piece })
    for (const prop of piece.props) if (prop.method) register(prop.method, [], { piece, prop })
  }
  // A name that is documented on its own wins over a same-spelled alias of something else.
  for (const [key, list] of methods) {
    if (!names.has(key) && aliases.has(key) && list.length > 1) {
      const own = list.filter((h) => h.piece.fn === key || h.prop?.method === key)
      if (own.length) methods.set(key, own)
    }
  }

  const byKindMap = new Map()
  const byStageMap = new Map()
  for (const p of pieces) {
    if (!byKindMap.has(p.kind)) byKindMap.set(p.kind, [])
    byKindMap.get(p.kind).push(p)
    if (!byStageMap.has(p.stage)) byStageMap.set(p.stage, [])
    byStageMap.get(p.stage).push(p)
  }

  return {
    pieces,
    byId: (id) => byIdMap.get(id),
    byMethod: (method) => methods.get(method)?.[0],
    // Several pieces can print one method (`s` in Drum and Synth); byMethod returns the first registered.
    byMethodAll: (method) => [...(methods.get(method) ?? [])],
    byKind: (kind) => [...(byKindMap.get(kind) ?? [])],
    byStage: (stage) => [...(byStageMap.get(stage) ?? [])]
  }
}

// @ts-ignore import.meta.glob is Vite's; the project's jsconfig does not load its client types.
const modules = import.meta.glob(['./pieces/*.js', '!./pieces/_*.js'], { eager: true })

const files = Object.keys(modules)
  .sort()
  .map((path) => ({ source: 'pieces/' + path.slice('./pieces/'.length), pieces: modules[path].default }))

export const manifest = createManifest(files)
export const { pieces, byId, byMethod, byMethodAll, byKind, byStage } = manifest
export default manifest
