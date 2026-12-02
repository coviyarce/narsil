// The printer: golden files and the printer invariants of PLAN 3.6. Regenerate the goldens after a deliberate
// change with UPDATE_GOLDEN=1 npx vitest run test/core/print.test.js, then read the diff.
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { print, compressBar, rhythmText, fmt } from '../../src/core/print/index.js'
import { createManifest } from '../../src/core/manifest/index.js'
import { createProgram, tracksOf, isValidLabel } from '../../src/core/tree/index.js'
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
    expect(code).toContain(`acid: n("<0 4 0 9 7>*16".sub("7").add("<7 [7 6] 5 [5 6]>")).scale('a:minor')`)
    expect(code).toContain(`  .s('supersaw')`)
    expect(code).toContain(`  .lpf(100).lpq(2).lpenv(slider(7.4, 0, 9)).lpdecay(0.12).lpsustain(0.2)`)
    expect(code).toContain(`  .delay(slider(0.63, 0, 1)).delayfeedback(0.6)`)
    expect(code).toContain(`  .distort(2).distortvol(0.7).distorttype('diode')`)
  })

  it('prints the kick, ducking the acid track, and the muted riser', () => {
    expect(code).toContain(`kick: s("bd bd bd bd").bank('RolandTR909')`)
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
    expect(code).toContain(`.bank('RolandTR909')`)
    expect(code).toContain(`s("bd bd bd bd")`)
    expect(code).not.toMatch(/bank\("/)
    expect(code).not.toMatch(/\.s\("/m) // a synth wave is a name
  })

  it('8: head and transforms on the first line, one indented line per module', () => {
    const bass = code.split('\n\n').find((s) => s.startsWith('bass:'))
    const [first, ...rest] = bass.split('\n')
    expect(first).toBe(`bass: n("-14".add("<7 [7 6] 5 [<5 -2> 6]>")).scale('a:minor').segment(16)`)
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
    expect(fmt(Infinity)).toBe('0')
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

  it('escapes quotes inside strings', () => {
    const b = new Build()
    b.track('drum', 'kick')
    b.set('kick', 'drum', 'kit', name("O'Brien"))
    expect(print(b.p, manifest).code).toContain(`.bank('O\\'Brien')`)
    const n = new Build()
    n.track('notes', 'lead')
    n.set('lead', 'notes', 'notes', mini('c "d" e'))
    expect(print(n.p, manifest).code).toContain('n("c \\"d\\" e")')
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
