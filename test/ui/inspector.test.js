import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import NsInspector from '../../src/components/inspector/NsInspector.vue'
import manifest from '../../src/core/manifest/index.js'
import { knobStep, posToValue } from '../../src/components/props/curve.js'

let wrapper
afterEach(() => wrapper?.unmount())

function fakeStore(pinned = []) {
  const calls = []
  return {
    calls,
    manifest,
    dispatch: vi.fn((...a) => (calls.push(['dispatch', ...a]), {})),
    beginDrag: vi.fn(() => calls.push(['beginDrag'])),
    endDrag: vi.fn(() => calls.push(['endDrag'])),
    select: vi.fn(),
    pin: vi.fn((...a) => calls.push(['pin', ...a])),
    unpin: vi.fn((...a) => calls.push(['unpin', ...a])),
    isPinned: (id, prop) => pinned.some((p) => p.nodeId === id && p.prop === prop)
  }
}

function setup(pieceId, props = {}, store = fakeStore()) {
  const node = { type: 'piece', id: 'n1', piece: pieceId, props }
  wrapper = mount(NsInspector, { props: { node, store, docsBase: 'https://strudel.cc' }, attachTo: document.body })
  return store
}

const knob = (name) => wrapper.find(`[data-prop="${name}"] [role="slider"]`)

describe('NsInspector', () => {
  it('renders every piece of the real manifest without errors', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const piece of manifest.pieces) {
      const node = { type: 'piece', id: 'n1', piece: piece.id, props: {} }
      const w = mount(NsInspector, { props: { node, store: fakeStore(), docsBase: 'https://strudel.cc' } })
      expect(w.find('h2').text(), piece.id).toBe(piece.label)
      expect(w.text(), piece.id).toContain(piece.glossary)
      for (const p of piece.props.filter((x) => !x.hidden)) {
        expect(w.find(`[data-prop="${p.name}"]`).exists(), `${piece.id}.${p.name}`).toBe(true)
      }
      for (const p of piece.props.filter((x) => x.hidden)) {
        expect(w.find(`[data-prop="${p.name}"]`).exists(), `${piece.id}.${p.name} hidden`).toBe(false)
      }
      w.unmount()
    }
    expect(errors).not.toHaveBeenCalled()
    expect(warns).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('shows the label first, the Strudel name second and the Docs link third', () => {
    setup('filter', { cutoff: { t: 'num', v: 800 } })
    const row = wrapper.find('[data-prop="cutoff"] .ns-prop__title')
    expect(row.text()).toMatch(/^Cutoff\s*800 Hz\s*·\s*lpf\s*·\s*Docs/)
    const link = row.find('a')
    expect(link.attributes('href')).toBe('https://strudel.cc/learn/effects/#lpf')
  })

  it('puts the piece Docs link and Strudel name in the head of a function piece', () => {
    setup('faster')
    const names = wrapper.find('.ns-inspector__names')
    expect(names.find('code').text()).toBe('fast')
    expect(names.find('a').attributes('href')).toMatch(/^https:\/\/strudel\.cc\/learn\//)
  })

  it('uses the Varda base when told to', () => {
    const node = { type: 'piece', id: 'n1', piece: 'filter', props: {} }
    wrapper = mount(NsInspector, { props: { node, store: fakeStore(), docsBase: 'https://varda.covilabs.com' } })
    expect(wrapper.find('[data-prop="cutoff"] a').attributes('href')).toBe('https://varda.covilabs.com/learn/effects/#lpf')
  })

  it('gives the knob the real value as aria-valuetext and a name', () => {
    setup('filter', { cutoff: { t: 'num', v: 800 } })
    const k = knob('cutoff')
    expect(k.attributes('aria-valuetext')).toBe('800 Hz')
    expect(k.attributes('aria-label') ?? wrapper.find('[data-prop="cutoff"]').text()).toContain('Cutoff')
    expect(wrapper.find('[data-prop="cutoff"] input').exists()).toBe(true)
  })

  it('a knob change dispatches setProp with the real value', async () => {
    const store = setup('filter', { cutoff: { t: 'num', v: 800 } })
    await knob('cutoff').trigger('keydown', { key: 'End' })
    const call = store.calls.find((c) => c[0] === 'dispatch')
    expect(call[1]).toBe('setProp')
    expect(call[2]).toEqual({ nodeId: 'n1', prop: 'cutoff', value: { t: 'num', v: 20000 } })
    await knob('cutoff').trigger('keydown', { key: 'ArrowUp' })
    const range = { min: 20, max: 20000, step: 1, curve: 'log' }
    const up = store.calls.filter((c) => c[0] === 'dispatch').at(-1)
    expect(up[2].value.v).toBeGreaterThan(800)
    expect(up[2].value.v).toBeLessThanOrEqual(posToValue(Math.round(valueToPosOf(800)) + 2 * knobStep(range), range)) // the knob snaps to its step grid
  })

  it('one Arrow key moves a fine-step number by a property step, PageUp by about ten (Envelope 0..9 step 0.1)', async () => {
    const store = setup('filter', { envelope: { t: 'num', v: 3 } })
    const last = () => store.calls.filter((c) => c[0] === 'dispatch').at(-1)[2].value.v
    await knob('envelope').trigger('keydown', { key: 'ArrowUp' })
    expect(last()).toBeCloseTo(3.1, 5)
    await knob('envelope').trigger('keydown', { key: 'ArrowDown' })
    expect(last()).toBeCloseTo(2.9, 5)
    await knob('envelope').trigger('keydown', { key: 'PageUp' })
    expect(last()).toBeGreaterThanOrEqual(3.9)
    expect(last()).toBeLessThanOrEqual(4.3)
  })

  it('keeps a live value live when the knob moves', async () => {
    const store = setup('filter', { cutoff: { t: 'live', v: 800, min: 20, max: 20000 } })
    await knob('cutoff').trigger('keydown', { key: 'Home' })
    expect(store.calls.find((c) => c[0] === 'dispatch')[2].value).toEqual({ t: 'live', v: 20, min: 20, max: 20000 })
  })

  it('wraps one drag in beginDrag and endDrag, coalescing the changes', async () => {
    const store = setup('filter', { cutoff: { t: 'num', v: 800 } })
    const wrap = wrapper.find('[data-prop="cutoff"] .ns-prop__controls')
    await wrap.trigger('pointerdown', { button: 0 })
    expect(store.beginDrag).toHaveBeenCalledTimes(1)
    await knob('cutoff').trigger('keydown', { key: 'ArrowUp' })
    expect(store.calls.find((c) => c[0] === 'dispatch')[3]).toEqual({ coalesce: true })
    expect(store.endDrag).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('pointerup'))
    expect(store.endDrag).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('pointerup'))
    expect(store.endDrag).toHaveBeenCalledTimes(1)
    expect(store.calls.map((c) => c[0])).toEqual(['beginDrag', 'dispatch', 'endDrag'])
  })

  it('a keyboard change outside a drag does not coalesce and does not touch the drag methods', async () => {
    const store = setup('filter', { cutoff: { t: 'num', v: 800 } })
    await knob('cutoff').trigger('keydown', { key: 'ArrowUp' })
    expect(store.beginDrag).not.toHaveBeenCalled()
    expect(store.calls.find((c) => c[0] === 'dispatch')[3]).toEqual({ coalesce: false })
  })

  it('exact entry dispatches the typed real value', async () => {
    const store = setup('filter', { cutoff: { t: 'num', v: 800 } })
    const input = wrapper.find('[data-prop="cutoff"] input')
    await input.setValue('1200')
    await input.trigger('keydown', { key: 'Enter' })
    await input.trigger('blur')
    const calls = store.calls.filter((c) => c[0] === 'dispatch')
    expect(calls.at(-1)[2]).toEqual({ nodeId: 'n1', prop: 'cutoff', value: { t: 'num', v: 1200 } })
  })

  it('the Live toggle changes num to live and back', async () => {
    const store = setup('filter', { cutoff: { t: 'num', v: 800 } })
    const toggle = wrapper.find('[data-prop="cutoff"] [aria-pressed]')
    expect(toggle.attributes('aria-label')).toBe('Live Cutoff')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    await toggle.trigger('click')
    expect(store.calls.at(-1)).toEqual([
      'dispatch', 'setProp', { nodeId: 'n1', prop: 'cutoff', value: { t: 'live', v: 800, min: 20, max: 20000 } }
    ])
    await wrapper.setProps({ node: { type: 'piece', id: 'n1', piece: 'filter', props: { cutoff: { t: 'live', v: 800, min: 20, max: 20000 } } } })
    const on = wrapper.find('[data-prop="cutoff"] [aria-label="Live Cutoff"]')
    expect(on.attributes('aria-pressed')).toBe('true')
    await on.trigger('click')
    expect(store.calls.at(-1)[2].value).toEqual({ t: 'num', v: 800 })
  })

  it('shows Live and Pin only for live properties', () => {
    setup('filter')
    expect(wrapper.find('[data-prop="cutoff"] [aria-label="Live Cutoff"]').exists()).toBe(true)
    expect(wrapper.find('[data-prop="resonance"] [aria-label="Live Resonance"]').exists()).toBe(false)
    expect(wrapper.find('[data-prop="resonance"] [aria-label^="Pin"]').exists()).toBe(false)
  })

  it('pins and unpins a live property', async () => {
    const store = setup('filter', { cutoff: { t: 'live', v: 800, min: 20, max: 20000 } })
    const pin = wrapper.find('[data-prop="cutoff"] [aria-label="Pin Cutoff to Perform"]')
    expect(pin.attributes('aria-pressed')).toBe('false')
    await pin.trigger('click')
    expect(store.pin).toHaveBeenCalledWith('n1', 'cutoff')
    wrapper.unmount()
    const pinnedStore = setup('filter', { cutoff: { t: 'live', v: 800, min: 20, max: 20000 } }, fakeStore([{ nodeId: 'n1', prop: 'cutoff' }]))
    const on = wrapper.find('[data-prop="cutoff"] [aria-label="Pin Cutoff to Perform"]')
    expect(on.attributes('aria-pressed')).toBe('true')
    await on.trigger('click')
    expect(pinnedStore.unpin).toHaveBeenCalledWith('n1', 'cutoff')
  })

  it('explains why Pin is off until Live is on', () => {
    setup('filter', { cutoff: { t: 'num', v: 800 } })
    expect(wrapper.find('[data-prop="cutoff"]').text()).toContain('Turn Live on to pin.')
  })

  it('renders one XY pad beside the knobs for a pair of xy properties', () => {
    setup('filter')
    expect(wrapper.findAll('.ns-prop-xy')).toHaveLength(1)
    expect(wrapper.find('.ns-prop-xy').text()).toContain('Cutoff')
    const sliders = wrapper.findAll('.ns-prop-xy [role="slider"]')
    expect(sliders).toHaveLength(2)
    expect(sliders[0].attributes('aria-valuetext')).toBe('800 Hz')
    expect(wrapper.find('[data-prop="cutoff"]').exists()).toBe(true)
    expect(wrapper.find('[data-prop="resonance"]').exists()).toBe(true)
  })

  it('an XY move dispatches the real values and wraps the drag', async () => {
    const store = setup('filter', { cutoff: { t: 'num', v: 800 } })
    const pad = wrapper.find('.ns-prop-xy')
    await pad.trigger('pointerdown', { button: 0 })
    const sliders = pad.findAll('[role="slider"]')
    await sliders[0].trigger('keydown', { key: 'End' })
    await sliders[1].trigger('keydown', { key: 'End' })
    window.dispatchEvent(new Event('pointerup'))
    const sets = store.calls.filter((c) => c[0] === 'dispatch').map((c) => c[2])
    expect(sets).toContainEqual({ nodeId: 'n1', prop: 'cutoff', value: { t: 'num', v: 20000 } })
    expect(sets).toContainEqual({ nodeId: 'n1', prop: 'resonance', value: { t: 'num', v: 50 } })
    expect(store.calls[0][0]).toBe('beginDrag')
    expect(store.calls.at(-1)[0]).toBe('endDrag')
  })

  it('falls back to a read-only view for a type with no editor yet', () => {
    setup('layer')
    const ro = wrapper.findAll('.ns-prop-readonly')
    expect(ro.length).toBeGreaterThan(0)
    expect(wrapper.find('[data-prop="children"]').classes()).toContain('ns-prop-readonly')
  })
})

function valueToPosOf(v) {
  return Math.log(v / 20) / Math.log(20000 / 20) * 1000
}
