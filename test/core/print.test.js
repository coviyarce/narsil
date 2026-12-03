// The printer: golden files and the printer invariants of PLAN 3.6. Regenerate the goldens after a deliberate
// change with UPDATE_GOLDEN=1 npx vitest run test/core/print.test.js, then read the diff.
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { print, compressBar, rhythmText, fmt, roundToStep } from '../../src/core/print/index.js'
import { createManifest } from '../../src/core/manifest/index.js'
import { createProgram, tracksOf, isValidLabel, setProp } from '../../src/core/tree/index.js'
import seed from '../../src/core/manifest/seed.json'
import { goldens, manifest, Build, rhythm, num, name, live, mini } from '../golden/programs.js'

const goldenPath = (n) => resolve(dirname(fileURLToPath(import.meta.url)), '..', 'golden', `${n}.strudel`)

describe('golden files', () => {
  for (const [n, g] of Object.entries(goldens)) {
    it(n, () => {
      const { code } = print(g.build(), manifest, g.mode ?? 'display')
      const path = goldenPath(n)
      if (process.env.UPDATE_GOLDEN || !existsSync(path)) writeFileSync(path, code)
      expect(code).toBe(readFileSync(path, 'utf8'))
    })
  }
})

describe('the trance template (PLAN 3.6)', () => {
  const { code } = print(goldens.trance.build(), manifest)
  const lines = code.split('\n')

  it('has tempo first, Master last and no voice in display mode', () => {
    expect(lines[0]).toBe('setcpm(140/4)')
    expect(lines.filter(Boolean).at(-1)).toBe('all(x => x.djf(slider(0.5, 0, 1)))')
    expect(code).not.toContain('voice')
  })

  it('prints the acid track as the plan shows it', () => {
    expect(code).toContain(`acid: n("<0 4 0 9 7>*16".sub("7").add("<7 [7 6] 5 [5 6]>")).scale('g:minor')`)
    expect(code).toContain(`  .s('supersaw')`)
    expect(code).toContain(`  .lpf(100).lpq(2).lpenv(slider(7.4, 0, 9)).lpdecay(0.12).lpsustain(0.2)`)
    expect(code).toContain(`  .delay(slider(0.63, 0, 1)).delayfeedback(0.6)`)
    expect(code).toContain(`  .distort(1).distortvol(0.7).distorttype('diode')`)
  })

  it('prints the kick, ducking the acid track, and the muted riser', () => {
    expect(code).toContain(`kick: s("bd_haus bd_haus bd_haus bd_haus")`)
    expect(code).toContain(`.duckorbit("1").duckdepth(0.8).orbit(2)`)
    expect(code).toContain(`_riser: s("white*16")`)
  })

  it('writes the voice as a comment in export mode only', () => {
    const exported = print(goldens.trance.build(), manifest, 'export').code
    expect(exported).toContain('// voice: microphone wet, echo 0.3, space 0.4')
    expect(exported.replace(/\/\/ voice:.*\n\n/, '')).toBe(code)
  })
})

describe('invariants (PLAN 3.6)', () => {
  const program = goldens.trance.build()
  const { code } = print(program, manifest)
  const tracks = tracksOf(program)

  it('1 and 2: labels are valid and the prefix carries mute and solo', () => {
    for (const t of tracks) expect(isValidLabel(t.label)).toBe(true)
    const m = print(goldens['mute-solo'].build(), manifest).code
    expect(m).toMatch(/^_kick: /m)
    expect(m).toMatch(/^Ssnare: /m)
    expect(m).toMatch(/^lead: /m)
  })

  it('3: every track ends with its own .orbit(n), the last call of its text, once', () => {
    const statements = code.split('\n\n').filter((s) => /^_?S?[a-z][a-z0-9]*:/.test(s))
    expect(statements).toHaveLength(tracks.length)
    statements.forEach((s, i) => {
      expect(s.trimEnd().endsWith(`.orbit(${tracks[i].orbit})`)).toBe(true)
      expect(s.match(/\.orbit\(/g)).toHaveLength(1)
    })
    expect(new Set(tracks.map((t) => t.orbit)).size).toBe(tracks.length)
  })

  it('3: children of a stack share the track orbit', () => {
    const c = print(goldens['layer-stack'].build(), manifest).code
    expect(c.match(/\.orbit\(/g)).toHaveLength(1)
  })

  it('4: duck prints the target track orbit, and nothing when the target is absent', () => {
    const c = print(goldens.duck.build(), manifest).code
    expect(c).toContain('.duckorbit("1")')
    expect(c.match(/duckorbit/g)).toHaveLength(1) // the bass has a dangling target and prints none
    const kick = new Build()
    kick.track('drum', 'kick')
    expect(print(kick.p, manifest).code).not.toContain('duckorbit')
  })

  it('5: documented names only, never an alias', () => {
    const documented = new Set(manifest.pieces.flatMap((p) => [p.fn, ...p.props.map((x) => x.method)]).filter(Boolean))
    const aliases = new Set(manifest.pieces.flatMap((p) => p.aliases ?? []))
    for (const e of seed.entries) for (const a of e.aliases ?? []) aliases.add(a)
    for (const a of documented) aliases.delete(a)
    for (const g of Object.values(goldens)) {
      const c = print(g.build(), manifest, g.mode).code
      for (const call of c.matchAll(/(?:^|[.\s(])([a-zA-Z][a-zA-Z0-9]*)\(/g)) expect(aliases.has(call[1]), `alias ${call[1]}`).toBe(false)
    }
    expect(code).toContain('.segment(16)') // never seg
  })

  it('6: patterns in double quotes, names in single quotes', () => {
    expect(code).toContain(`.s('supersaw')`)
    expect(code).toContain(`s("bd_haus bd_haus bd_haus bd_haus")`)
    expect(code).not.toMatch(/bank\("/)
    expect(code).not.toMatch(/\.s\("/m) // a synth wave is a name
  })

  it('8: head and transforms on the first line, one indented line per module', () => {
    const bass = code.split('\n\n').find((s) => s.startsWith('bass:'))
    const [first, ...rest] = bass.split('\n')
    expect(first).toBe(`bass: n("-14".add("<7 [7 6] 5 [<5 -2> 6]>")).scale('g:minor').segment(16)`)
    expect(rest.length).toBeGreaterThanOrEqual(3)
    for (const line of rest) expect(line).toMatch(/^ {2}\./)
  })
})

describe('rhythm strings (invariant 7)', () => {
  const text = (token, on, bars) => rhythmText(rhythm(token, on, bars))

  it('four on the floor is 4 tokens', () => expect(text('bd', [0, 4, 8, 12])).toBe('bd bd bd bd'))
  it('off-beat hats are 8 tokens', () => expect(text('hh', [2, 6, 10, 14])).toBe('~ hh ~ hh ~ hh ~ hh'))
  it('anything finer is 16 tokens', () => expect(text('sd', [0, 3, 6])).toBe('sd ~ ~ sd ~ ~ sd ~ ~ ~ ~ ~ ~ ~ ~ ~'))
  it('an empty bar is 4 rests', () => expect(text('bd', [])).toBe('~ ~ ~ ~'))
  it('a full bar of sixteenths is 16 tokens', () => expect(text('hh', [...Array(16).keys()]).split(' ')).toHaveLength(16))
  it('several bars print as <[..] [..]>, each bar with its own slot count', () => expect(text('bd', [0, 8, 16, 18], 2)).toBe('<[bd ~ bd ~] [bd bd ~ ~ ~ ~ ~ ~]>'))

  it('is exact: expanding the text back to 16 steps gives the original steps', () => {
    const cases = [[0, 4, 8, 12], [2, 6, 10, 14], [0, 3, 6, 7, 10, 13], [1], [15], [0, 8], [], [...Array(16).keys()], [0, 2, 4, 6, 8, 10, 12, 14]]
    for (const on of cases) {
      const bar = Array.from({ length: 16 }, (_, i) => on.includes(i))
      const slots = compressBar(bar, 'x')
      expect([4, 8, 16]).toContain(slots.length)
      const stride = 16 / slots.length
      const back = Array.from({ length: 16 }, (_, i) => i % stride === 0 && slots[i / stride] === 'x')
      expect(back).toEqual(bar)
      // shortest: the next shorter count is not exact
      if (slots.length > 4) {
        const shorter = slots.length / 2
        expect(bar.every((v, i) => !v || i % (16 / shorter) === 0)).toBe(false)
      }
    }
  })

  it('every slot is one token', () => {
    expect(text('bd', [0, 4, 8, 12]).split(' ').every((t) => t === 'bd' || t === '~')).toBe(true)
  })
})

describe('values', () => {
  it('prints numbers in their shortest exact form, with a leading zero', () => {
    expect([fmt(0.5), fmt(7), fmt(-14), fmt(0.12), fmt(1e-7), fmt(-0), fmt(20000), fmt(2.25)]).toEqual(['0.5', '7', '-14', '0.12', '1e-7', '0', '20000', '2.25'])
    expect(() => fmt(Infinity)).toThrow(/finite/)
    expect(() => fmt(NaN)).toThrow(/finite/)
  })

  it('prints a live value as slider(v, min, max) and keeps it for knobs that are not flagged live', () => {
    const b = new Build()
    b.track('drum', 'kick')
    b.set('kick', 'mixer', 'pan', live(0.25, 0, 1))
    expect(print(b.p, manifest).code).toContain('.pan(slider(0.25, 0, 1))')
  })

  it('prints a property only when primary, live or not the default', () => {
    const b = new Build()
    b.track('drum', 'kick')
    b.add('kick', 'echo').add('kick', 'filter')
    let c = print(b.p, manifest).code
    expect(c).toContain('.delay(0.5)') // primary, at its default
    expect(c).not.toContain('delaytime') // not primary, at its default
    expect(c).not.toContain('.bank(') // kit at its default
    expect(c).not.toContain('lpq')
    b.set('kick', 'echo', 'time', num(0.4))
    c = print(b.p, manifest).code
    expect(c).toContain('.delay(0.5).delaytime(0.4)') // contiguous, in manifest order
    b.set('kick', 'filter', 'resonance', live(1, 0, 50)) // live prints even at the default
    expect(print(b.p, manifest).code).toContain('.lpq(slider(1, 0, 50))')
  })

  it('escapes a single quote in a name; setProp refuses what cannot be printed safely', () => {
    const b = new Build()
    b.track('drum', 'kick')
    b.set('kick', 'drum', 'kit', name("O'Brien"))
    expect(print(b.p, manifest).code).toContain(`.bank('O\\'Brien')`)
    const n = new Build()
    n.track('notes', 'lead')
    const host = n.piece('lead', 'notes').id
    for (const src of ['c "d" e', 'a\\b', 'a\nb']) {
      expect(setProp(n.p, manifest, { nodeId: host, prop: 'notes', value: mini(src) }).refused).toMatch(/cannot contain/)
    }
    expect(setProp(b.p, manifest, { nodeId: b.piece('kick', 'drum').id, prop: 'kit', value: name('a\nb') }).refused).toMatch(/line break/)
  })

  it('a raw value that is one double-quoted literal is a pattern leaf, so it highlights', () => {
    const b = new Build()
    b.track('drum', 'kick')
    b.set('kick', 'drum', 'rhythm', { t: 'raw', src: '"bd*2 sd"' })
    const { code, spans } = print(b.p, manifest)
    expect(spans.some((s) => s.kind === 'pattern' && code.slice(s.from, s.to) === '"bd*2 sd"')).toBe(true)
    b.set('kick', 'drum', 'rhythm', { t: 'raw', src: 'cat("bd", "sd")' })
    const p2 = print(b.p, manifest)
    expect(p2.spans.some((s) => s.kind === 'pattern')).toBe(false)
  })

  it('rounds numbers to the property step and refuses to print NaN', () => {
    const b = new Build()
    b.track('drum', 'kick')
    b.add('kick', 'echo')
    b.p = { ...b.p, children: b.p.children.map((s) => (s.type === 'track' ? { ...s, chain: { ...s.chain, links: s.chain.links.map((l) => (l.piece === 'echo' ? { ...l, props: { ...l.props, mix: { t: 'num', v: 0.1 + 0.2 } } } : l)) } } : s)) }
    expect(print(b.p, manifest).code).toContain('.delay(0.3)')
    expect(roundToStep(0.30000000000000004, 0.01)).toBe(0.3)
    expect(roundToStep(7.4, 1)).toBe(7)
    expect(roundToStep(1.23456, undefined)).toBe(1.23456)
    b.p = { ...b.p, children: b.p.children.map((s) => (s.type === 'track' ? { ...s, orbit: NaN } : s)) }
    expect(() => print(b.p, manifest)).toThrow(/finite/)
  })

  it('each module added at its defaults is audible', () => {
    for (const piece of manifest.byKind('module').filter((p) => p.id !== 'mixer')) {
      const b = new Build()
      b.track('drum', 'kick')
      b.add('kick', piece.id)
      const text = print(b.p, manifest).code
      const primary = piece.props.find((p) => p.primary)
      expect(primary, `${piece.id} has a primary property`).toBeDefined()
      expect(text, piece.id).toContain(`.${primary.method}(`)
    }
    const d = new Build()
    d.track('drum', 'kick')
    d.add('kick', 'drive')
    expect(print(d.p, manifest).code).toContain('.distort(')
    const n = new Build()
    n.track('notes', 'lead')
    expect(print(n.p, manifest).code).toContain('.scale(')
  })

  it('two tracks named Kick are kick and kick2', () => {
    const b = new Build()
    b.track('drum', 'Kick')
    b.track('drum', 'Kick')
    const code = print(b.p, manifest).code
    expect(code).toMatch(/^kick: /m)
    expect(code).toMatch(/^kick2: /m)
  })

  it('prints Master properties in manifest order when a Master piece exists, documented names otherwise', () => {
    const p = createProgram()
    const q = { ...p, children: [...p.children, { type: 'master', id: 'n50', props: { djf: { t: 'num', v: 0.4 } } }] }
    expect(print(q, manifest).code).toContain('all(x => x.djf(0.4))')
    const bad = { ...p, children: [...p.children, { type: 'master', id: 'n51', props: { notAStrudelName: { t: 'num', v: 1 } } }] }
    expect(() => print(bad, manifest)).toThrow(/documented/)
  })

  it('prints a raw value and a raw statement verbatim', () => {
    const b = new Build()
    b.track('drum', 'kick')
    b.set('kick', 'drum', 'rhythm', { t: 'raw', src: '"bd*2 sd"' })
    b.p = { ...b.p, children: [...b.p.children, { type: 'raw', id: 'n900', src: '// hello\nhush()' }] }
    const { code } = print(b.p, manifest)
    expect(code).toContain('kick: s("bd*2 sd")')
    expect(code).toContain('// hello\nhush()')
  })

  it('keeps the comments above a statement', () => {
    const b = new Build()
    const t = b.track('drum', 'kick')
    b.p = { ...b.p, children: b.p.children.map((s) => (s.id === t.id ? { ...s, leading: '// the kick\n' } : s)) }
    expect(print(b.p, manifest).code).toContain('// the kick\nkick: s(')
  })

  it('prints a chain with several chains values as stack(a, b), multi-line', () => {
    const c = print(goldens['layer-stack'].build(), manifest).code
    expect(c).toMatch(/^fullkit: stack\(\n {2}s\(".*"\)\.bank\('RolandTR909'\),\n {2}n\(".*"\)\.scale\('d:dorian'\)\n\)\n {2}\./m)
  })

  it('the empty program is the tempo only; a program with no children is empty text', () => {
    expect(print(createProgram(), manifest).code).toBe('setcpm(120/4)\n')
    expect(print({ ...createProgram(), children: [] }, manifest)).toEqual({ code: '', spans: [] })
  })

  it('skips a Master with no properties', () => {
    const p = createProgram()
    const q = { ...p, children: [...p.children, { type: 'master', id: 'n50', props: {} }] }
    expect(print(q, manifest).code).toBe('setcpm(120/4)\n')
  })

  it('works with a manifest that has no pieces for a node (unknown piece prints nothing, head prints silence)', () => {
    const b = new Build()
    b.track('drum', 'kick')
    const empty = createManifest([{ source: 'none', pieces: [] }])
    const code = print(b.p, empty).code
    expect(code).toContain('kick: silence')
  })
})

describe('Notes: n() with degrees, note() with note names (docs/NOTES-UX.md)', () => {
  const build = (src) => {
    const b = new Build()
    b.track('notes', 'lead')
    b.set('lead', 'notes', 'notes', mini(src)).set('lead', 'notes', 'key', name('g:minor'))
    return print(b.p, manifest).code
  }
  it('prints degrees as n("…").scale(key)', () => {
    expect(build('0 2 ~ 4')).toContain(`lead: n("0 2 ~ 4").scale('g:minor')`)
  })
  it('prints note names as note("…") and drops the key, whatever the case', () => {
    const code = build('g3 Bb3 ~ e3')
    expect(code).toContain('lead: note("g3 Bb3 ~ e3")')
    expect(code).not.toContain('.scale(')
    expect(build('<[c4 ~] [db4 ~]>')).toContain('note("<[c4 ~] [db4 ~]>")')
  })
  it('keeps the spans: the note() method belongs to the notes property', () => {
    const b = new Build()
    b.track('notes', 'lead')
    b.set('lead', 'notes', 'notes', mini('g3 a3'))
    const { code, spans } = print(b.p, manifest)
    const at = code.indexOf('note(')
    expect(spans.some((s) => s.prop === 'notes' && s.from <= at && s.to > at)).toBe(true)
  })
})
