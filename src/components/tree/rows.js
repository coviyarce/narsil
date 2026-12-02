// The tree's rows and the actions on them (PLAN 4.1), as plain functions of (program, manifest).
// buildRows flattens the program into rows in tree order; planActions says, for one row, what each of the six
// actions would do, or why it cannot. NsTree.vue only shows the rows and runs the plans.

import { iconFor, ROW_ICONS } from './icons.js'
import { pieceLabel, summarizeFree, summarizePiece } from './summaries.js'

/** @typedef {import('../../contracts/tree').Program} Program */
/** @typedef {import('../../contracts/manifest').Manifest} Manifest */

export const STATE_WORDS = { on: 'Playing', mute: 'Muted', solo: 'Solo' }
export const ACTIONS = ['add', 'up', 'down', 'duplicate', 'wrap', 'delete']

/**
 * @typedef {object} Row
 * @property {string} id node id (a layer row uses its chain's id)
 * @property {string} kind program | tempo | track | piece | layer | master | voice | raw
 * @property {number} level aria-level: the program is 1
 * @property {string} name the text of the row (what type-ahead matches)
 * @property {string} state a state word for tracks and the voice ('' otherwise)
 * @property {string} summary one line about the row
 * @property {any} icon
 * @property {string | null} parentId
 * @property {string[]} childIds
 * @property {number} size how many rows share the parent
 * @property {number} pos this row's place among them, from 1
 * @property {any} node
 * @property {{ trackId?: string, chainId?: string, chainKind?: string, role?: string, index?: number, patternOf?: { nodeId: string, prop: string }, chain?: any }} ctx
 */

/**
 * Every row of the program in tree order. Program > Tempo, tracks (> head, links, nested layers and pattern
 * pieces), Master, raw code, and the Voice last.
 * @param {Program} program
 * @param {Manifest} manifest
 * @returns {{ rows: Row[], byId: Map<string, Row> }}
 */
export function buildRows(program, manifest) {
  /** @type {Row[]} */
  const rows = []
  const names = program.meta?.displayNames ?? {}
  /** @type {Map<string, Row>} */
  const byId = new Map()

  /** @returns {Row} */
  const push = (row) => {
    row.childIds = []
    rows.push(row)
    byId.set(row.id, row)
    const parent = row.parentId ? byId.get(row.parentId) : undefined
    parent?.childIds.push(row.id)
    row.pos = (parent?.childIds.length ?? 1)
    row.size = 1
    return row
  }

  const root = push({
    id: program.id, kind: 'program', level: 1, name: program.meta?.name || 'Untitled', state: '', summary: '',
    icon: ROW_ICONS.program, parentId: null, childIds: [], node: program, ctx: {}
  })

  /** A piece (or raw node) of a chain, with the rows of what it holds. */
  const pieceRows = (/** @type {any} */ node, /** @type {any} */ chain, /** @type {string} */ role, /** @type {number} */ index, /** @type {string} */ parentId, /** @type {number} */ level, /** @type {any} */ track, /** @type {string} */ chainKind) => {
    const piece = node.type === 'piece' ? manifest.byId(node.piece) : undefined
    const patternProp = piece?.props.find((p) => p.type === 'pattern' || p.type === 'notes')
    const row = push({
      id: node.id, kind: node.type === 'piece' ? 'piece' : 'raw', level, name: pieceLabel(node, manifest), state: '',
      summary: node.type === 'piece' ? summarizePiece(node, manifest) : (node.src ?? '').split('\n')[0].slice(0, 40),
      icon: node.type === 'piece' ? iconFor(piece?.icon) : ROW_ICONS.raw, parentId, childIds: [], node,
      ctx: { trackId: track.id, chainId: chain.id, chainKind, role, index, chain, patternOf: patternProp ? { nodeId: node.id, prop: patternProp.name } : undefined }
    })
    if (node.type !== 'piece') return
    for (const [prop, v] of Object.entries(node.props ?? {})) {
      const value = /** @type {any} */ (v)
      if (value?.t === 'chains') {
        value.chains.forEach((c, i) => {
          const layer = push({
            id: c.id, kind: 'layer', level: level + 1, name: `Layer ${i + 1}`, state: '', summary: '', icon: ROW_ICONS.layer,
            parentId: row.id, childIds: [], node: c, ctx: { trackId: track.id, chainId: c.id, chainKind: 'layer', role: 'chain' }
          })
          chainRows(c, layer.id, level + 2, track, 'layer')
        })
      } else if (value?.t === 'chain') {
        const type = piece?.props.find((p) => p.name === prop)?.type
        chainRows(value.chain, row.id, level + 1, track, type === 'chain' ? 'layer' : 'pattern')
      }
    }
  }

  /** The head (unless it is only a literal value) and the links of a chain. */
  const chainRows = (/** @type {any} */ chain, /** @type {string} */ parentId, /** @type {number} */ level, /** @type {any} */ track, /** @type {string} */ kind) => {
    if (chain.head.type !== 'literal') pieceRows(chain.head, chain, 'head', -1, parentId, level, track, kind)
    chain.links.forEach((l, i) => pieceRows(l, chain, 'link', i, parentId, level, track, kind))
  }

  for (const s of /** @type {any[]} */ (program.children)) {
    if (s.type === 'tempo') {
      push({ id: s.id, kind: 'tempo', level: 2, name: 'Tempo', state: '', summary: `${s.bpm} BPM`, icon: ROW_ICONS.tempo, parentId: root.id, childIds: [], node: s, ctx: {} })
    } else if (s.type === 'track') {
      const head = s.chain.head
      const headPiece = head.type === 'piece' ? manifest.byId(head.piece) : undefined
      const track = push({
        id: s.id, kind: 'track', level: 2, name: names[s.id] ?? s.label, state: STATE_WORDS[s.state] ?? '', summary: pieceLabel(head, manifest),
        icon: iconFor(headPiece?.icon) ?? ROW_ICONS.track, parentId: root.id, childIds: [], node: s, ctx: { trackId: s.id, chainId: s.chain.id, chainKind: 'track', role: 'track' }
      })
      chainRows(s.chain, track.id, 3, s, 'track')
    } else if (s.type === 'master') {
      push({ id: s.id, kind: 'master', level: 2, name: 'Master', state: '', summary: summarizeFree(s.props), icon: ROW_ICONS.master, parentId: root.id, childIds: [], node: s, ctx: {} })
    } else {
      push({ id: s.id, kind: 'raw', level: 2, name: 'Code', state: '', summary: (s.src ?? '').split('\n')[0].slice(0, 40), icon: ROW_ICONS.raw, parentId: root.id, childIds: [], node: s, ctx: {} })
    }
  }
  const v = program.voice
  push({ id: v.id, kind: 'voice', level: 2, name: 'Voice', state: '', summary: `microphone ${v.mode}`, icon: ROW_ICONS.voice, parentId: root.id, childIds: [], node: v, ctx: {} })
  root.summary = `${rows.filter((r) => r.kind === 'track').length} tracks`
  for (const r of rows) r.size = r.parentId ? byId.get(r.parentId).childIds.length : 1
  return { rows, byId }
}

/**
 * What an undo or redo changed, in a few words for the status line: "Filter is back", "Echo removed", "Echo moved".
 * '' when it cannot be told.
 * @param {{ rows: Row[], byId: Map<string, Row> }} before
 * @param {{ rows: Row[], byId: Map<string, Row> }} after
 */
export function describeChange(before, after) {
  const gone = before.rows.filter((r) => !after.byId.has(r.id))
  const back = after.rows.filter((r) => !before.byId.has(r.id))
  const top = (/** @type {Row[]} */ list) => list.find((r) => !list.some((o) => o.id === r.parentId))
  if (back.length) return `${top(back).name} is back`
  if (gone.length) return `${top(gone).name} removed`
  const moved = after.rows.find((r) => before.byId.get(r.id) && (before.byId.get(r.id).pos !== r.pos || before.byId.get(r.id).parentId !== r.parentId))
  if (moved) return `${moved.name} moved`
  const changed = after.rows.find((r) => before.byId.get(r.id) && (before.byId.get(r.id).summary !== r.summary || before.byId.get(r.id).state !== r.state))
  return changed ? `${changed.name} changed` : ''
}

// ---------------------------------------------------------------- the actions

/**
 * @typedef {object} Plan
 * @property {boolean} enabled
 * @property {string} reason why it is disabled ('' when enabled)
 * @property {string} [command] the tree command to dispatch
 * @property {any} [args]
 * @property {string} [say] the announcement after it worked
 * @property {boolean} [confirm] ask first (Delete on a track)
 * @property {string} [confirmTitle]
 * @property {string} [confirmMessage]
 * @property {any} [event] for Add: what the host needs to open the Palette
 */

const no = (/** @type {string} */ reason) => ({ enabled: false, reason })

/** The stage of a chain node: its piece's stage, or null for code written by hand. */
const stageOf = (/** @type {any} */ node, /** @type {Manifest} */ manifest) => (node.type === 'piece' ? manifest.byId(node.piece)?.stage ?? null : null)

/** Move up or down one place among the pieces of the same stage (movePiece counts inside the stage). */
function planMove(/** @type {Row} */ row, /** @type {Manifest} */ manifest, /** @type {1 | -1} */ dir) {
  const above = dir < 0
  const word = above ? 'above' : 'below'
  if (row.kind === 'track') return no('Tracks play in the order of the code. Moving a track is not available yet.')
  if (row.kind !== 'piece' && row.kind !== 'raw') return no(`${row.name} stays where it is.`)
  if (row.ctx.role !== 'link') return no(`${row.name} starts its ${row.ctx.chainKind === 'track' ? 'track' : 'chain'}, so it stays first.`)
  if (row.kind === 'raw') return no('Code you wrote by hand stays where it is.')
  const stage = stageOf(row.node, manifest)
  if (stage === 4) return no('The Mixer always stays last.')
  const chain = row.ctx.chain
  /** @type {any[]} */
  const same = chain.links.filter((/** @type {any} */ l) => stageOf(l, manifest) === stage)
  const at = same.indexOf(row.node)
  const to = at + dir
  if (to < 0 || to >= same.length) {
    const next = above ? (row.ctx.index > 0 ? chain.links[row.ctx.index - 1] : chain.head) : chain.links[row.ctx.index + 1]
    const other = next ? pieceLabel(next, manifest) : ''
    if (!other) return no(`${row.name} is already ${above ? 'first' : 'last'}.`)
    if (stageOf(next, manifest) === 4) return no(`${row.name} cannot go ${word} ${other}: the Mixer always stays last.`)
    return no(`${row.name} cannot go ${word} ${other}: pieces keep a fixed order by kind.`)
  }
  return {
    enabled: true, reason: '', command: 'movePiece', args: { nodeId: row.id, toIndex: to },
    say: `${row.name} moved ${word} ${pieceLabel(same[to], manifest)}`
  }
}

/**
 * What each toolbar action would do for this row (null = nothing selected: the program).
 * @param {Row} row
 * @param {Manifest} manifest
 * @returns {Record<string, Plan>}
 */
export function planActions(row, manifest) {
  const isTrack = row.kind === 'track'
  const stack = manifest.byMethod('stack')?.piece ?? manifest.byId('layer')
  /** @type {Record<string, Plan>} */
  const plans = {}

  // Add
  if (['tempo', 'master', 'voice', 'raw'].includes(row.kind)) plans.add = no(`${row.name} takes no pieces. Select a track or a piece.`)
  else {
    plans.add = {
      enabled: true, reason: '', say: `Choose a piece to add to ${row.kind === 'program' ? 'a new track' : row.name}.`,
      event: { rowId: row.id, kind: row.kind, trackId: row.ctx.trackId, chainId: row.kind === 'layer' || row.ctx.chainKind !== 'track' ? row.ctx.chainId : undefined, patternOf: row.ctx.patternOf }
    }
  }

  plans.up = planMove(row, manifest, -1)
  plans.down = planMove(row, manifest, 1)

  plans.duplicate = isTrack
    ? { enabled: true, reason: '', command: 'duplicate', args: { trackId: row.id }, say: `${row.name} duplicated` }
    : no('Only a whole track can be duplicated.')

  plans.wrap = isTrack
    ? { enabled: true, reason: '', command: 'wrap', args: { trackId: row.id }, say: `${row.name} wrapped in ${stack?.label ?? 'Layer'}` }
    : no(`Only a whole track can be wrapped in ${stack?.label ?? 'Layer'}.`)

  // Delete
  const mixer = row.kind === 'piece' && stageOf(row.node, manifest) === 4
  if (row.kind === 'program') plans.delete = no('The project itself cannot be deleted.')
  else if (row.kind === 'tempo') plans.delete = no('Tempo is part of the project and cannot be deleted.')
  else if (row.kind === 'voice') plans.delete = no('The Voice is always there.')
  else if (row.kind === 'master') plans.delete = no('Master is always there.')
  else if (row.kind === 'layer') plans.delete = no('A layer goes when its pieces are removed. Remove the Layer piece to drop all of them.')
  else if (mixer) plans.delete = no('A track always has a Mixer, so it cannot be removed.')
  else if (isTrack || (row.ctx.role === 'head' && row.ctx.chainKind === 'track')) {
    plans.delete = {
      enabled: true, reason: '', command: 'removePiece', args: { nodeId: isTrack ? row.id : row.ctx.trackId }, confirm: true,
      confirmTitle: isTrack ? `Delete ${row.name}?` : 'Delete this track?',
      confirmMessage: `This removes the track${isTrack ? ` ${row.name}` : ''} and every piece on it. You can undo it with Ctrl+Z.`,
      say: isTrack ? `${row.name} deleted` : `${row.name} deleted with its track`
    }
  } else if (row.ctx.role === 'head') plans.delete = no('A pattern needs its starting value. Remove the whole piece that holds it instead.')
  else plans.delete = { enabled: true, reason: '', command: 'removePiece', args: { nodeId: row.id }, say: `${row.name} deleted` }
  return plans
}
