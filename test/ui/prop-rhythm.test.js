import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import NsInspector from '../../src/components/inspector/NsInspector.vue'
import NsPropRhythm from '../../src/components/props/NsPropRhythm.vue'
import manifest from '../../src/core/manifest/index.js'
import { createStore } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import { print } from '../../src/core/print/index.js'
import { createProgram, findNode, tracksOf } from '../../src/core/tree/index.js'
import { trance } from '../../src/core/snippets/templates.js'
import { addTrack } from '../../src/core/snippets/helpers.js'
import { addLayer, wrap } from '../../src/core/tree/commands.js'

// A frame loop under the test's control.
let queue = []
let cancelled = 0
let wrapper
beforeEach(() => {
  queue = []
  cancelled = 0
  vi.stubGlobal('requestAnimationFrame', (fn) => queue.push(fn) && queue.length)
  vi.stubGlobal('cancelAnimationFrame', () => { cancelled++ })
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.unstubAllGlobals()
})
const frame = () => {
  const run = queue
  queue = []
  run.forEach((fn) => fn(0))
}

function setup(template = trance, label = 'kick') {
  const engine = createMockEngine()
  const store = createStore({ engine, manifest, print: (p, mode) => print(p, manifest, mode), storage: null, template })
  const track = tracksOf(store.program.value).find((t) => t.label === label)
  const drum = track.chain.head
  const dispatch = vi.spyOn(store, 'dispatch')
  const Host = defineComponent({
    render: () => {
      const node = findNode(store.program.value, drum.id, manifest).node
      return h(NsPropRhythm, {
        prop: manifest.byId('drum').props.find((p) => p.name === 'rhythm'),
        nodeId: drum.id,
        value: node.props.rhythm,
        store
      })
    }
  })
  wrapper = mount(Host, { attachTo: document.body })
  return { store, engine, track, drum, dispatch }
}
const rhythmOf = (store, id) => findNode(store.program.value, id, manifest).node.props.rhythm
const stepKeys = () => wrapper.findAll('.cp-seq__cell [aria-pressed]')
const settle = async () => { await nextTick(); await nextTick() }

describe('NsPropRhythm', () => {
  it('shows one row named after the token, 16 steps, no Mute or Solo, and the caption', () => {
    setup()
    expect(wrapper.findAll('[role="row"]').length).toBe(2) // header + one track
    expect(wrapper.find('.cp-seq__track-name').text()).toBe('bd_haus')
    expect(stepKeys().length).toBe(16)
    expect(wrapper.find('.cp-seq__mute').exists()).toBe(false)
    expect(wrapper.find('.cp-seq__solo').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/Mute|Solo/)
    expect(wrapper.find('[data-testid="count"]').text()).toBe('4 of 16 steps on')
    expect(stepKeys()[0].attributes('aria-label')).toBe('bd_haus, step 1')
  })

  it('a step toggle dispatches one setProp with the right steps', async () => {
    const { store, drum, dispatch } = setup()
    await stepKeys()[1].trigger('click')
    await settle()
    expect(dispatch).toHaveBeenCalledTimes(1)
    const [cmd, args] = dispatch.mock.calls[0]
    expect(cmd).toBe('setProp')
    expect(args.nodeId).toBe(drum.id)
    expect(args.prop).toBe('rhythm')
    expect(args.value.t).toBe('rhythm')
    expect(args.value.bars).toBe(1)
    expect(args.value.token).toBe('bd_haus')
    expect(args.value.steps).toEqual(Array.from({ length: 16 }, (_, i) => i % 4 === 0 || i === 1))
    expect(rhythmOf(store, drum.id).steps[1]).toBe(true)
    expect(wrapper.find('[data-testid="count"]').text()).toBe('5 of 16 steps on')
    // and off again
    await stepKeys()[0].trigger('click')
    await settle()
    expect(dispatch).toHaveBeenCalledTimes(2)
    expect(rhythmOf(store, drum.id).steps[0]).toBe(false)
  })

  it('a structural change evaluates', async () => {
    const { engine } = setup()
    const before = engine.calls.evaluate.length
    await stepKeys()[2].trigger('click')
    await settle()
    expect(engine.calls.evaluate.length).toBe(before + 1)
  })

  it('changing the bars keeps the existing steps and extends with silence', async () => {
    const { store, drum, dispatch } = setup()
    const before = rhythmOf(store, drum.id).steps
    const bars = wrapper.findAll('fieldset').find((f) => f.text().includes('Bars'))
    const two = bars.findAll('input').find((x) => x.element.parentElement.textContent.includes('2'))
    await two.setValue(true)
    await settle()
    expect(dispatch).toHaveBeenCalledTimes(1)
    const v = rhythmOf(store, drum.id)
    expect(v.bars).toBe(2)
    expect(v.steps).toHaveLength(32)
    expect(v.steps.slice(0, 16)).toEqual(before)
    expect(v.steps.slice(16).every((s) => s === false)).toBe(true)
    expect(wrapper.text()).toContain('Bar shown')
    expect(wrapper.find('[data-testid="count"]').text()).toBe('4 of 32 steps on')
  })

  it('with several bars the picker shows 16 steps of one bar and a toggle writes into that bar', async () => {
    const { store, drum } = setup()
    const radios = () => wrapper.findAll('fieldset')
    const bars = radios().find((f) => f.text().includes('Bars') && !f.text().includes('Bar shown'))
    await bars.findAll('input').find((i) => i.element.parentElement.textContent.includes('4')).setValue(true)
    await settle()
    expect(rhythmOf(store, drum.id).bars).toBe(4)
    expect(stepKeys().length).toBe(16)
    const shown = radios().find((f) => f.text().includes('Bar shown'))
    expect(shown.findAll('input').length).toBe(4)
    await shown.findAll('input')[2].setValue(true)
    await settle()
    expect(wrapper.find('.cp-seq__title').text()).toContain('bar 3 of 4')
    await stepKeys()[5].trigger('click')
    await settle()
    const v = rhythmOf(store, drum.id)
    expect(v.steps.length).toBe(64)
    expect(v.steps[2 * 16 + 5]).toBe(true)
    expect(v.steps.filter(Boolean).length).toBe(5)
    // back to one bar keeps the first bar
    const back = radios().find((f) => f.text().includes('Bars') && !f.text().includes('Bar shown'))
    await back.findAll('input')[0].setValue(true)
    await settle()
    expect(rhythmOf(store, drum.id).steps).toHaveLength(16)
    expect(wrapper.text()).not.toContain('Bar shown')
  })

  it('changing the token keeps the steps and renames the row', async () => {
    const { store, drum, dispatch } = setup()
    const select = wrapper.find('select')
    expect([...select.element.options].map((o) => o.value)).toEqual(['bd_haus', 'bd', 'sd', 'hh', 'oh', 'cp', 'rim', 'lt', 'mt', 'ht', 'cr', 'rd', 'sh', 'cb', 'tb'])
    await select.setValue('sd')
    await settle()
    expect(dispatch).toHaveBeenCalledTimes(1)
    const v = rhythmOf(store, drum.id)
    expect(v.token).toBe('sd')
    expect(v.steps.filter(Boolean).length).toBe(4)
    expect(wrapper.find('.cp-seq__track-name').text()).toBe('sd')
  })

  it('moves the playhead from engine.playheads() and clears it when stopped', async () => {
    const { engine, track } = setup()
    const heads = {}
    engine.playheads = () => heads
    frame()
    expect(wrapper.find('.cp-seq__readout-value').text()).not.toContain('/ 16')
    heads[track.id] = 5
    frame()
    await nextTick()
    expect(wrapper.find('.cp-seq__readout-value').text()).toBe('06 / 16')
    expect(wrapper.find('.is-playhead').text()).toContain('6')
    heads[track.id] = -1
    frame()
    await nextTick()
    expect(wrapper.find('.cp-seq__readout-value').text()).not.toContain('/ 16')
  })

  it('stops the frame loop on unmount', () => {
    setup()
    frame()
    expect(queue.length).toBe(1)
    wrapper.unmount()
    wrapper = null
    expect(cancelled).toBeGreaterThan(0)
    frame() // a callback already queued does nothing and schedules nothing
    expect(queue.length).toBe(0)
  })

  it('inside a Layer it shows the sibling rows, each editing its own piece, still without Mute and Solo', async () => {
    const template = () => {
      let p = trance()
      const t = addTrack(p, manifest, 'drum', 'drums')
      p = wrap(t.program, manifest, { trackId: t.trackId }).program
      const host = tracksOf(p).find((x) => x.id === t.trackId).chain.head
      p = addLayer(p, manifest, { containerId: host.id, pieceId: 'drum' }).program
      return p
    }
    const engine = createMockEngine()
    const store = createStore({ engine, manifest, print: (p, mode) => print(p, manifest, mode), storage: null, template })
    const layerTrack = tracksOf(store.program.value).find((t) => t.label === 'drums')
    const chains = layerTrack.chain.head.props.children.chains
    const [a, b] = chains.map((c) => c.head)
    store.dispatch('setProp', { nodeId: b.id, prop: 'rhythm', value: { t: 'rhythm', bars: 1, token: 'sd', steps: Array.from({ length: 16 }, (_, i) => i === 4) } })
    const dispatch = vi.spyOn(store, 'dispatch')
    const Host = defineComponent({
      render: () => h(NsPropRhythm, {
        prop: manifest.byId('drum').props.find((p) => p.name === 'rhythm'),
        nodeId: a.id,
        value: findNode(store.program.value, a.id, manifest).node.props.rhythm,
        store
      })
    })
    wrapper = mount(Host, { attachTo: document.body })
    expect(wrapper.findAll('.cp-seq__track-name').map((n) => n.text())).toEqual(['bd', 'sd'])
    expect(wrapper.find('.cp-seq__mute').exists()).toBe(false)
    expect(wrapper.findAll('.cp-seq__cell [aria-pressed]').length).toBe(32)
    const sdStep = wrapper.findAll('.cp-seq__cell [aria-pressed]').filter((k) => k.attributes('aria-label').startsWith('sd,'))
    expect(sdStep[4].attributes('aria-pressed')).toBe('true')
    await sdStep[9].trigger('click')
    await settle()
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(dispatch.mock.calls[0][1].nodeId).toBe(b.id)
    expect(findNode(store.program.value, b.id, manifest).node.props.rhythm.steps.filter(Boolean).length).toBe(2)
    expect(findNode(store.program.value, a.id, manifest).node.props.rhythm.steps.filter(Boolean).length).toBe(4)
  })

  it('the inspector renders NsPropRhythm for Drum.rhythm', () => {
    const store = {
      manifest,
      dispatch: vi.fn(() => ({})),
      beginDrag: vi.fn(),
      endDrag: vi.fn(),
      select: vi.fn(),
      pin: vi.fn(),
      unpin: vi.fn(),
      isPinned: () => false
    }
    const node = { type: 'piece', id: 'n1', piece: 'drum', props: {} }
    wrapper = mount(NsInspector, { props: { node, store, docsBase: 'https://strudel.cc' }, attachTo: document.body })
    const row = wrapper.find('[data-prop="rhythm"]')
    expect(row.classes()).toContain('ns-prop-rhythm')
    expect(row.find('.cp-seq').exists()).toBe(true)
    expect(row.find('[data-testid="count"]').text()).toBe('4 of 16 steps on')
  })
})
