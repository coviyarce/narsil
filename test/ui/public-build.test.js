// The public build (VITE_NARSIL_PUBLIC=1): only clearly licensed sample packs are loaded, the snippets and kits that
// need the other packs are hidden, the trance template sounds with licensed samples only, and About offers the source.
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import sampleManifest from '../../samples/manifest.json'
import NsPalette from '../../src/components/palette/NsPalette.vue'
import NsPropKit from '../../src/components/props/NsPropKit.vue'
import NsAbout from '../../src/components/project/NsAbout.vue'
import manifest from '../../src/core/manifest/index.js'
import { createStore } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import { print } from '../../src/core/print/index.js'
import { sampleMapsFor } from '../../src/app/compose.js'
import { trance } from '../../src/core/snippets/index.js'
import { publicLicenceMarkdown } from '../../src/components/project/publicLicences.js'

const wrappers = []
afterEach(() => { while (wrappers.length) wrappers.pop().unmount() })

const PUBLIC_IDS = ['uzu-drumkit', 'pad', 'breaks', 'piano', 'sonic-pi', 'meadowlark']
const drumPiece = manifest.byId('drum')

describe('samples/manifest.json', () => {
  it('marks exactly the clearly licensed packs public', () => {
    const pub = sampleManifest.packs.filter((p) => p.public === true).map((p) => p.id).sort()
    expect(pub).toEqual([...PUBLIC_IDS].sort())
    for (const p of sampleManifest.packs) expect(typeof p.public, p.id).toBe('boolean')
  })

  it('never marks a pack without a clear licence public', () => {
    for (const p of sampleManifest.packs.filter((x) => x.public)) {
      expect(p.class, p.id).toBe('clear')
      expect(p.licence.id, p.id).not.toBe('none')
      expect(p.licence.id, p.id).not.toBe('custom-attribution')
    }
    for (const id of ['tidal-drum-machines', 'dirt-samples', 'uzu-wavetables', 'garden']) {
      expect(sampleManifest.packs.find((p) => p.id === id).public, id).toBe(false)
    }
  })
})

describe('sample maps', () => {
  it('the public build loads only public packs', () => {
    expect(sampleMapsFor(true)).toEqual(PUBLIC_IDS.map((id) => `/samples/${id}/strudel.json`))
    expect(sampleMapsFor(true).join()).not.toContain('tidal-drum-machines')
  })

  it('the private build still loads the 0.1 packs including tidal-drum-machines', () => {
    expect(sampleMapsFor(false)).toContain('/samples/tidal-drum-machines/strudel.json')
    expect(sampleMapsFor(false)).toHaveLength(7)
  })
})

describe('the trance template', () => {
  it('uses only licensed sounds: no kit bank, bd_haus (Sonic Pi) and hh (uzu-drumkit)', () => {
    const code = print(trance(manifest), manifest).code
    expect(code).not.toMatch(/Roland|TR909|TR808|bank\(/)
    expect(code).toContain('s("bd_haus bd_haus bd_haus bd_haus")')
    expect(code).toContain('s("~ hh ~ hh ~ hh ~ hh")')
  })
})

describe('Palette in the public build', () => {
  const names = (publicBuild) => {
    const store = createStore({ engine: createMockEngine(), manifest, print: (p, mode) => print(p, manifest, mode), storage: null })
    const w = mount(NsPalette, { props: { store, docsBase: 'https://strudel.cc', publicBuild }, attachTo: document.body })
    wrappers.push(w)
    return w.findAll('[data-group="Instruments and kits"] .cp-key').map((k) => k.text())
  }

  it('hides the 909 and 808 kicks and keeps the house kick', () => {
    const list = names(true)
    expect(list).toContain('House kick')
    expect(list).toContain('Hats')
    expect(list).not.toContain('909 kick')
    expect(list).not.toContain('808 kick')
  })

  it('shows them when the build is not public', () => {
    const list = names(false)
    expect(list).toEqual(expect.arrayContaining(['House kick', '909 kick', '808 kick']))
  })
})

describe('Drum kit select in the public build', () => {
  const kitValues = (publicBuild, value) => {
    const store = createStore({ engine: createMockEngine(), manifest, print: (p, mode) => print(p, manifest, mode), storage: null })
    const prop = drumPiece.props.find((p) => p.name === 'kit')
    const w = mount(NsPropKit, { props: { prop, nodeId: 'n1', value, store, publicBuild }, attachTo: document.body })
    wrappers.push(w)
    return [...w.element.querySelectorAll('select option')].map((o) => o.value)
  }

  it('lists only None in the public build', () => {
    expect(kitValues(true)).toEqual([''])
  })
  it('lists the Roland kits in the private build', () => {
    expect(kitValues(false)).toEqual(['', 'RolandTR909', 'RolandTR808'])
  })
  it('keeps a kit that an opened project already uses, so the select shows it', () => {
    expect(kitValues(true, { t: 'name', v: 'RolandTR909' })).toEqual(['', 'RolandTR909'])
  })
})

describe('About in the public build', () => {
  const open = (props) => {
    const w = mount(NsAbout, { props: { modelValue: true, ...props }, attachTo: document.body })
    wrappers.push(w)
    return document.body
  }

  it('offers the source and names the AGPL, in both builds', () => {
    for (const publicBuild of [true, false]) {
      const body = open({ publicBuild })
      const text = body.querySelector('[data-source-policy]').textContent.replace(/\s+/g, ' ')
      expect(text).toContain('https://github.com/coviyarce/narsil')
      expect(text).toContain('AGPL-3.0-or-later')
      expect(text).toContain('includes Strudel')
      expect(body.querySelector('[data-source-policy] a').getAttribute('href')).toBe('https://github.com/coviyarce/narsil')
      wrappers.pop().unmount()
    }
  })

  it('credits and records only the public packs', () => {
    const body = open({ publicBuild: true })
    const credits = body.querySelector('[data-credits]').textContent
    expect(credits).toContain('Salamander Grand Piano V3 by Alexander Holm')
    expect(credits).toContain('CC BY 3.0')
    expect(credits).toContain('Sonic Pi')
    expect(credits).toContain('Meadowlark')
    expect(credits).toContain('Switch Angel')
    const record = body.querySelector('[data-licences]').innerHTML
    for (const hidden of ['tidal-drum-machines', 'Dirt-Samples', 'uzu-wavetables', 'garden', 'No licence stated']) {
      expect(record, hidden).not.toContain(hidden)
    }
    expect(record).toContain('uzu-drumkit')
  })

  it('publicLicenceMarkdown lists every public pack and no other', () => {
    const md = publicLicenceMarkdown(sampleManifest)
    for (const p of sampleManifest.packs) expect(md.includes(`### ${p.title} `), p.id).toBe(p.public)
  })
})
