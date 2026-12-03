// Span invariants (PLAN 3.6), checked over every golden program: spans nest and never cross, every character that
// is not whitespace is covered by a leaf span, every node and every printed property has a span, and one module is
// one contiguous range.
import { describe, expect, it } from 'vitest'
import { print } from '../../src/core/print/index.js'
import { walk } from '../../src/core/tree/index.js'
import { goldens, manifest } from '../golden/programs.js'

const KINDS = ['label', 'function', 'pattern', 'number', 'name', 'punctuation', 'comment']

const contains = (a, b) => a.from <= b.from && b.to <= a.to
const disjoint = (a, b) => a.to <= b.from || b.to <= a.from

/** A leaf is a span with no other span strictly inside it (equal ranges do not count as inside). */
function leaves(spans) {
  return spans.filter((s) => !spans.some((o) => o !== s && contains(s, o) && (o.from !== s.from || o.to !== s.to)))
}

for (const [name, g] of Object.entries(goldens)) {
  describe(`spans of ${name}`, () => {
    const program = g.build()
    const { code, spans } = print(program, manifest, g.mode)

    it('are inside the text, non-empty, with a known kind', () => {
      for (const s of spans) {
        expect(s.from).toBeGreaterThanOrEqual(0)
        expect(s.to).toBeLessThanOrEqual(code.length)
        expect(s.to).toBeGreaterThan(s.from)
        expect(KINDS).toContain(s.kind)
        expect(typeof s.nodeId).toBe('string')
      }
    })

    it('nest and never cross', () => {
      for (let i = 0; i < spans.length; i++) {
        for (let j = i + 1; j < spans.length; j++) {
          const a = spans[i]
          const b = spans[j]
          expect(disjoint(a, b) || contains(a, b) || contains(b, a), `${JSON.stringify(a)} crosses ${JSON.stringify(b)}`).toBe(true)
        }
      }
    })

    it('cover every non-whitespace character with a leaf span', () => {
      const covered = new Uint8Array(code.length)
      for (const s of leaves(spans)) covered.fill(1, s.from, s.to)
      for (let i = 0; i < code.length; i++) {
        if (!/\s/.test(code[i])) expect(covered[i], `char ${i} '${code[i]}' near "${code.slice(Math.max(0, i - 12), i + 12)}"`).toBe(1)
      }
    })

    it('give every printed node a span of its whole text', () => {
      const byNode = new Map()
      for (const s of spans) if (s.prop === undefined) byNode.set(s.nodeId, [...(byNode.get(s.nodeId) ?? []), s])
      for (const f of walk(program, manifest)) {
        const n = f.node
        if (n.type === 'program') continue
        if (n.type === 'voice') {
          expect(byNode.has(n.id)).toBe(g.mode === 'export')
          continue
        }
        if (n.type === 'master' && !Object.keys(n.props).length) continue
        if (n.type === 'piece' && manifest.byId(n.piece).form === 'group' && !byNode.has(n.id)) continue // a module with nothing to print
        expect(byNode.has(n.id), `${n.type} ${n.id} has no span`).toBe(true)
      }
    })

    it('make one module one contiguous range, tiled by its property spans', () => {
      for (const f of walk(program, manifest)) {
        const n = f.node
        if (n.type !== 'piece') continue
        const piece = manifest.byId(n.piece)
        if (piece.form !== 'group') continue
        const whole = spans.filter((s) => s.nodeId === n.id && s.prop === undefined).sort((a, b) => b.to - b.from - (a.to - a.from))[0]
        if (!whole) continue
        const props = spans.filter((s) => s.nodeId === n.id && s.prop !== undefined && contains(whole, s))
        // the outermost span of each property, in text order
        const outer = props.filter((s) => !props.some((o) => o !== s && o.prop === s.prop && contains(o, s) && (o.from !== s.from || o.to !== s.to)))
        const dedup = [...new Map(outer.map((s) => [s.prop, s])).values()].sort((a, b) => a.from - b.from)
        let at = whole.from
        for (const s of dedup) {
          expect(s.from, `${n.piece}.${s.prop} starts where the previous ended`).toBe(at)
          at = s.to
        }
        expect(at).toBe(whole.to)
        // text of each property: .method(...) or the head call method(...)
        for (const s of dedup) {
          const p = piece.props.find((x) => x.name === s.prop)
          const text = code.slice(s.from, s.to)
          // a Notes property written as note names prints note(...) instead of n(...) (src/core/print/notes.js)
          const method = p.type === 'notes' && text.startsWith('note(') ? 'note' : p.method
          expect(text.replace(/^\./, '').startsWith(`${method}(`), text).toBe(true)
          expect(text.endsWith(')')).toBe(true)
        }
      }
    })

    it('have one span for the whole text of each track', () => {
      const tracks = program.children.filter((c) => c.type === 'track')
      for (const t of tracks) {
        const s = spans.find((x) => x.nodeId === t.id && x.prop === undefined && x.kind === 'label' && x.to - x.from > t.label.length + 1)
        expect(s, t.label).toBeDefined()
        expect(code.slice(s.from, s.to).startsWith(`${{ on: '', mute: '_', solo: 'S' }[t.state]}${t.label}:`)).toBe(true)
        expect(code.slice(s.from, s.to).trimEnd().endsWith(`.orbit(${t.orbit})`)).toBe(true)
      }
    })
  })
}

describe('span details', () => {
  const program = goldens['live-sliders'].build()
  const { code, spans } = print(program, manifest)

  it('a live value has a number leaf that starts at its first argument (the slider id is slider_<from>)', () => {
    const filter = [...walk(program, manifest)].map((f) => f.node).find((n) => n.piece === 'filter')
    const num = spans.filter((s) => s.nodeId === filter.id && s.prop === 'cutoff' && s.kind === 'number')[0]
    expect(code.slice(num.from, num.to)).toBe('800')
    expect(code.slice(num.from - 7, num.from)).toBe('slider(')
  })

  it('classifies a pattern, a name and a function', () => {
    const t = print(goldens.trance.build(), manifest)
    const text = (s) => t.code.slice(s.from, s.to)
    expect(t.spans.some((s) => s.kind === 'pattern' && text(s) === '"bd_haus bd_haus bd_haus bd_haus"')).toBe(true)
    expect(t.spans.some((s) => s.kind === 'name' && text(s) === "'supersaw'")).toBe(true)
    expect(t.spans.some((s) => s.kind === 'function' && text(s) === 'lpf')).toBe(true)
    expect(t.spans.some((s) => s.kind === 'label' && text(s) === '_riser')).toBe(true)
    const e = print(goldens['trance-export'].build(), manifest, 'export')
    expect(e.spans.filter((s) => s.kind === 'comment').map((s) => e.code.slice(s.from, s.to))).toEqual(['// voice: microphone wet, echo 0.3, space 0.4'])
  })
})
