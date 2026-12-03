// What the Editor can edit on a track: the notes of its Notes head (the piano roll), or the first rhythm in it (the
// step rows of a drum track, a Layer's sibling rows included). Pure JS.

/**
 * @param {any} track a TrackNode
 * @param {any} manifest
 * @returns {{ kind: 'notes' | 'drum', node: any } | null}
 */
export function editableOf(track, manifest) {
  const head = track?.chain?.head
  if (head?.type === 'piece' && manifest.byId(head.piece)?.props.some((p) => p.type === 'notes')) return { kind: 'notes', node: head }
  const drum = findPiece(track?.chain, (n) => manifest.byId(n.piece)?.props.some((p) => p.type === 'rhythm'))
  return drum ? { kind: 'drum', node: drum } : null
}

/** The first piece node in a chain (depth first, nested chains included) that passes the test. */
function findPiece(/** @type {any} */ chain, /** @type {(n: any) => boolean} */ test) {
  if (!chain || chain.type !== 'chain') return null
  for (const n of [chain.head, ...(chain.links ?? [])]) {
    if (n?.type !== 'piece') continue
    if (test(n)) return n
    for (const v of Object.values(n.props ?? {})) {
      const x = /** @type {any} */ (v)
      if (x?.t === 'chain') {
        const hit = findPiece(x.chain, test)
        if (hit) return hit
      } else if (x?.t === 'chains') {
        for (const c of x.chains) {
          const hit = findPiece(c, test)
          if (hit) return hit
        }
      }
    }
  }
  return null
}

/**
 * The track a node belongs to, when that track has something for the Editor.
 * @param {any} program
 * @param {string | null} nodeId
 * @param {any} manifest
 * @param {(program: any, id: string, manifest: any) => any} findNode
 */
export function editorTrackFor(program, nodeId, manifest, findNode) {
  if (!nodeId) return null
  const f = findNode(program, nodeId, manifest)
  const track = f?.track ?? (f?.node?.type === 'track' ? f.node : null)
  return track && editableOf(track, manifest) ? track : null
}
