// Program validation (PLAN 3.5, 3.6 invariants 1, 3, 4). Returns a list of problems, empty when the program is sound.

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */
/** @typedef {{ path: string, message: string }} Problem */

import { isValidLabel } from './labels.js'
import { tracksOf, walk } from './nodes.js'

/**
 * @param {Program} program
 * @param {Manifest} manifest
 * @returns {Problem[]}
 */
export function validateProgram(program, manifest) {
  /** @type {Problem[]} */
  const out = []
  const bad = (/** @type {string} */ path, /** @type {string} */ message) => out.push({ path, message })

  if (!program || program.type !== 'program') return [{ path: '', message: 'not a program' }]

  // Unique ids.
  const seen = new Set()
  for (const f of walk(program, manifest)) {
    if (typeof f.node.id !== 'string' || !f.node.id) bad('', 'a node has no id')
    else if (seen.has(f.node.id)) bad(f.node.id, `duplicate id '${f.node.id}'`)
    else seen.add(f.node.id)
  }

  // The id counter is ahead of every id, so no id is ever reused.
  let top = 0
  for (const f of walk(program, manifest)) top = Math.max(top, Number(/^n(\d+)$/.exec(f.node.id)?.[1] ?? 0))
  if (!(program.meta?.nextId > top)) bad('meta.nextId', `nextId ${program.meta?.nextId} must be above the highest id (n${top})`)

  // Statements: a Tempo first (when there is one), a Master last (when there is one).
  program.children.forEach((s, i) => {
    if (s.type === 'tempo' && i !== 0) bad(s.id, 'Tempo must come first')
    if (s.type === 'master' && i !== program.children.length - 1) bad(s.id, 'Master must come last')
  })

  const tracks = tracksOf(program)
  const trackIds = new Set(tracks.map((t) => t.id))
  const labels = new Map()
  const orbits = new Map()

  tracks.forEach((t) => {
    const at = `track ${t.id}`
    if (!isValidLabel(t.label)) bad(at, `label '${t.label}' must match [a-z][a-z0-9]*, not end in '_' and not be a reserved word`)
    if (labels.has(t.label)) bad(at, `label '${t.label}' is also used by ${labels.get(t.label)}`)
    else labels.set(t.label, t.id)
    if (!Number.isInteger(t.orbit) || t.orbit < 1) bad(at, `orbit ${t.orbit} must be a whole number from 1`)
    else if (orbits.has(t.orbit)) bad(at, `orbit ${t.orbit} is also used by ${orbits.get(t.orbit)}`)
    else orbits.set(t.orbit, t.id)
    if (!['on', 'mute', 'solo'].includes(t.state)) bad(at, `state '${t.state}' must be on, mute or solo`)

    // The chain: a stage 0 head, then links in rising stage order, exactly one Mixer, last.
    const { head, links } = t.chain
    if (head.type === 'piece') {
      const p = manifest.byId(head.piece)
      if (!p) bad(head.id, `unknown piece '${head.piece}'`)
      else if (p.stage !== 0) bad(head.id, `${p.label} is stage ${p.stage}; a track starts with a stage 0 piece`)
    }
    let last = 0
    let mixers = 0
    links.forEach((l, i) => {
      if (l.type !== 'piece') return
      const p = manifest.byId(l.piece)
      if (!p) return bad(l.id, `unknown piece '${l.piece}'`)
      if (p.stage < last) bad(l.id, `${p.label} (stage ${p.stage}) is out of order after stage ${last}`)
      last = Math.max(last, p.stage)
      if (p.stage === 4) {
        mixers++
        if (i !== links.length - 1) bad(l.id, 'the Mixer must be last in the chain')
      } else if (p.stage === 0) bad(l.id, `${p.label} can only start a track`)
    })
    if (mixers !== 1) bad(at, `a track needs exactly one Mixer, found ${mixers}`)
  })

  // Pieces everywhere: known, props known, duck refs valid.
  for (const f of walk(program, manifest)) {
    const n = f.node
    if (n.type === 'piece') {
      const p = manifest.byId(n.piece)
      if (!p) {
        if (f.role !== 'head' && f.role !== 'link') bad(n.id, `unknown piece '${n.piece}'`)
        continue
      }
      if (f.role === 'link' && f.kind === 'pattern' && p.placement !== 'in-pattern') bad(n.id, `${p.label} cannot sit inside a pattern`)
      if (f.role === 'link' && f.kind !== 'pattern' && p.placement === 'in-pattern') bad(n.id, `${p.label} belongs inside a pattern, not on a track`)
      for (const key of Object.keys(n.props)) {
        const def = p.props.find((pp) => pp.name === key)
        if (!def) bad(n.id, `${p.label} has no property '${key}'`)
        else if (def.hidden) bad(n.id, `${p.label}: hidden property '${key}' must not be stored (the track holds it)`)
      }
    }
    if (n.type === 'piece' || n.type === 'master' || n.type === 'voice') {
      for (const [key, v] of Object.entries(n.props)) {
        if (v && /** @type {any} */ (v).t === 'track') {
          const ref = /** @type {any} */ (v).ref
          if (!trackIds.has(ref)) bad(n.id, `${key} points at '${ref}', which is not a track`)
          else if (f.track && ref === f.track.id) bad(n.id, `${key}: a track cannot duck itself`)
        }
      }
    }
  }
  return out
}
