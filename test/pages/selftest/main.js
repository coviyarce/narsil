// Manifest self-test page (B12, PLAN 3.4, 8.2 item 2). window.__selftest.run() boots the real engine and checks:
//   names     every piece fn, module method and alias exists as a Pattern method or a global function in the eval scope
//   examples  every piece example evaluates (transpiler + evaluate), returns a Pattern, and queryArc(0, 1) does not throw
//   builds    every snippet builder and template prints (display + export) and evaluates with zero errors and at
//             least one event in 4 cycles
//   docs      every piece/prop docs path has a seed entry with docsVerified true, or is listed as unverified in the seed
// Sample maps are loaded when reachable. When they are not, sample-based programs must still evaluate; that is
// recorded as `samples: 'not loaded'`, never as an evaluation error.
import { Pattern } from '@strudel/core'
import { boot } from '../../../src/engine/boot.js'
import manifest from '../../../src/core/manifest/index.js'
import seed from '../../../src/core/manifest/seed.json'
import { docsUrl } from '../../../src/core/manifest/docs.js'
import { print } from '../../../src/core/print/index.js'
import { createProgram, setTrackState, tracksOf } from '../../../src/core/tree/index.js'
import { snippets, templates } from '../../../src/core/snippets/index.js'

const SAMPLE_MAPS = ['/samples/uzu-drumkit/strudel.json']
const usesSamples = (code) => /\b(s|sound|bank|n)\(/.test(code)
const msg = (e) => String(e?.message ?? e)

async function probeSamples() {
  const status = []
  for (const url of SAMPLE_MAPS) {
    try {
      const r = await fetch(url)
      const text = r.ok ? (await r.text()).trim() : ''
      status.push({ url, ok: r.ok && text.startsWith('{') })
    } catch {
      status.push({ url, ok: false })
    }
  }
  return status
}

async function run() {
  const evalErrors = []
  const sampleProbe = await probeSamples()
  const samplesLoaded = sampleProbe.every((s) => s.ok)
  const engine = await boot({
    sampleMaps: sampleProbe.filter((s) => s.ok).map((s) => s.url),
    hooks: { onEvalError: (e) => evalErrors.push(msg(e)) }
  })

  /** Evaluate without playing; returns { errors, isPattern, haps }. */
  async function evaluate(code, cycles) {
    evalErrors.length = 0
    const out = { errors: [], isPattern: false, haps: 0 }
    try {
      const pattern = await engine.evaluate(code, false)
      out.isPattern = pattern instanceof Pattern || typeof pattern?.queryArc === 'function'
      if (out.isPattern) out.haps = pattern.queryArc(0, cycles).length
    } catch (e) {
      out.errors.push(msg(e))
    }
    out.errors.push(...evalErrors)
    return out
  }

  const exists = (name) => typeof Pattern.prototype[name] === 'function' || typeof globalThis[name] === 'function'
  const items = []
  const add = (group, name, source, fields) => {
    const problems = fields.problems ?? []
    items.push({ group, name, source, ok: problems.length === 0, ...fields, problems })
  }

  // ---- names and examples, per piece
  for (const piece of manifest.pieces) {
    const names = [
      ...(piece.fn ? [['fn', piece.fn]] : []),
      ...(piece.aliases ?? []).map((a) => ['alias', a]),
      ...piece.props.filter((p) => p.method).map((p) => ['method', p.method])
    ]
    const missing = names.filter(([, n]) => !exists(n)).map(([kind, n]) => `${kind} ${n}`)
    add('names', piece.id, `pieces/${piece.id}`, {
      checked: names.length,
      problems: missing.map((m) => `${m} is not a Pattern method or global function in the eval scope`)
    })

    const r = await evaluate(piece.example, 1)
    const problems = r.errors.map((e) => `eval error: ${e}`)
    if (!r.errors.length && !r.isPattern) problems.push('example did not return a Pattern')
    add('examples', piece.id, `pieces/${piece.id}`, {
      code: piece.example,
      haps: r.haps,
      samples: usesSamples(piece.example) && !samplesLoaded ? 'not loaded' : 'n/a',
      problems
    })
  }

  // ---- snippets and templates
  const builds = [
    ...snippets.map((s) => ({ kind: 'snippet', id: s.id, make: () => s.build(manifest, createProgram()).program })),
    ...templates.map((t) => ({ kind: 'template', id: t.id, make: () => t.build(manifest) }))
  ]
  for (const b of builds) {
    const problems = []
    let haps = 0
    let samples = 'n/a'
    let status = 'ok'
    const codes = {}
    const base = b.make()
    const tracks = tracksOf(base)
    const noTracks = tracks.length === 0
    const allMuted = !noTracks && tracks.every((t) => t.state === 'mute')
    if (noTracks) status = 'no tracks by design'
    if (allMuted) status = 'muted by design'
    // A muted build is also checked with every track on: that copy must make sound.
    let unmuted = null
    if (allMuted) {
      unmuted = base
      for (const t of tracks) {
        const r = setTrackState(unmuted, manifest, { trackId: t.id, state: 'on' })
        if (r.refused) problems.push(`could not set track ${t.id} on: ${r.refused}`)
        else unmuted = r.program
      }
    }
    const variants = [
      ...['display', 'export'].map((mode) => ({ label: mode, program: base, mode, needEvents: !noTracks && !allMuted })),
      ...(unmuted ? ['display', 'export'].map((mode) => ({ label: `${mode} (all tracks on)`, program: unmuted, mode, needEvents: true })) : [])
    ]
    for (const v of variants) {
      let code
      try {
        code = print(v.program, manifest, v.mode).code
        codes[v.label] = code
      } catch (e) {
        problems.push(`${v.label} print threw: ${msg(e)}`)
        continue
      }
      const r = await evaluate(code, 4)
      for (const e of r.errors) problems.push(`${v.label} eval error: ${e}`)
      if (!r.errors.length && !r.isPattern) problems.push(`${v.label} did not return a Pattern`)
      if (v.needEvents && !r.errors.length && r.isPattern && r.haps < 1) problems.push(`${v.label} has no event in 4 cycles`)
      if (v.needEvents) haps = Math.max(haps, r.haps)
      if (usesSamples(code) && !samplesLoaded) samples = 'not loaded'
    }
    add('builds', `${b.kind}:${b.id}`, `snippets/${b.kind}s`, { haps, samples, status, code: codes['display (all tracks on)'] ?? codes.display, problems })
  }

  // ---- docs
  const byDocs = new Map()
  for (const e of seed.entries) {
    if (!e.docs) continue
    if (!byDocs.has(e.docs)) byDocs.set(e.docs, [])
    byDocs.get(e.docs).push(e)
  }
  const docsChecked = []
  for (const piece of manifest.pieces) {
    const paths = [
      ...(piece.docs ? [[`piece ${piece.id}`, piece.docs]] : []),
      ...piece.props.filter((p) => p.docs).map((p) => [`prop ${piece.id}.${p.name}`, p.docs])
    ]
    for (const [where, path] of paths) {
      const entries = byDocs.get(path) ?? []
      const verified = entries.some((e) => e.docsVerified === true)
      add('docs', where, `pieces/${piece.id}`, {
        path,
        status: verified ? 'verified' : entries.length ? 'listed (unverified in the seed)' : 'missing',
        problems: entries.length ? [] : [`docs path ${path} has no seed entry`]
      })
      const [page, hash = ''] = path.split('#')
      docsChecked.push({ where, path, page, anchor: decodeURIComponent(hash), url: docsUrl(path) })
    }
  }

  return { samples: { loaded: samplesLoaded, maps: sampleProbe }, sources: seed.sources, items, docsChecked }
}

window.__selftest = { run }
