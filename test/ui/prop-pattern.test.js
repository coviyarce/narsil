import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import NsPropPattern from '../../src/components/props/NsPropPattern.vue'
import manifest from '../../src/core/manifest/index.js'
import { createStore } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import { print } from '../../src/core/print/index.js'
import { addPiece, createProgram, tracksOf } from '../../src/core/tree/index.js'

let wrapper
afterEach(() => wrapper?.unmount())

const headOf = (store) => tracksOf(store.program.value)[0].chain.head

function setup(key) {
  const engine = createMockEngine()
  const template = () => addPiece(createProgram(), manifest, { pieceId: 'notes' }).program
  const store = createStore({ engine, manifest, print: (p, mode) => print(p, manifest, mode), storage: null, template })
  if (key) store.dispatch('setProp', { nodeId: headOf(store).id, prop: 'key', value: { t: 'name', v: key } })
  const prop = manifest.byId('notes').props.find((p) => p.name === 'notes')
  const mountIt = (value = headOf(store).props.notes) =>
    (wrapper = mount(NsPropPattern, {
      props: { prop, nodeId: headOf(store).id, value, store, docsHref: 'https://strudel.cc/reference/#n' },
      attachTo: document.body
    }))
  return { store, engine, mountIt }
}

const input = () => wrapper.find('input')
const press = async (name) => {
  const b = wrapper.find(`button[aria-label="${name}"]`)
  expect(b.exists(), name).toBe(true)
  await b.trigger('pointerdown', { button: 0 })
  await b.trigger('pointerup')
}
const status = () => wrapper.find('[data-testid="status"]').text()

describe('NsPropPattern', () => {
  it('shows the stored mini-notation, the help line and a Docs link to mini-notation', () => {
    setup().mountIt()
    expect(input().element.value).toBe('0 2 4 7')
    const help = wrapper.find('[data-testid="help"]')
    expect(help.text()).toContain('Numbers are notes of the key: 0 is the first note.')
    expect(help.text()).toContain('<0 4> alternates each cycle.')
    expect(help.find('a').attributes('href')).toBe('https://strudel.cc/learn/mini-notation/')
  })

  it('typing then Enter dispatches setProp with the mini Value', async () => {
    const { store, mountIt } = setup()
    mountIt()
    const spy = vi.spyOn(store, 'dispatch')
    await input().setValue('0 <2 3> 7')
    await input().trigger('keydown', { key: 'Enter' })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0]).toBe('setProp')
    expect(spy.mock.calls[0][1]).toMatchObject({ prop: 'notes', value: { t: 'mini', src: '0 <2 3> 7' } })
    expect(headOf(store).props.notes).toEqual({ t: 'mini', src: '0 <2 3> 7' })
  })

  it('saves on blur and, after a pause, while typing', async () => {
    vi.useFakeTimers()
    try {
      const { store, mountIt } = setup()
      mountIt()
      const spy = vi.spyOn(store, 'dispatch')
      await input().setValue('1 2')
      expect(spy).not.toHaveBeenCalled()
      vi.advanceTimersByTime(800)
      expect(spy).toHaveBeenCalledTimes(1)
      await input().setValue('1 2 3')
      await input().trigger('blur')
      expect(spy).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the tree refusal inline and keeps the text', async () => {
    setup().mountIt()
    await input().setValue('0 "2')
    await input().trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.text()).toContain('A pattern cannot contain a double quote, a backslash or a line break.')
    expect(input().attributes('aria-invalid')).toBe('true')
    expect(input().element.value).toBe('0 "2')
    await input().setValue('0 2')
    expect(wrapper.text()).not.toContain('cannot contain a double quote')
  })

  it('a piano key inserts its degree in g:minor at the caret and auditions the track\'s sound', async () => {
    const { engine, mountIt } = setup('g:minor')
    mountIt()
    const el = input().element
    el.setSelectionRange(1, 1) // '0| 2 4 7'
    await press('G3')
    expect(el.value).toBe('0 0 2 4 7')
    el.setSelectionRange(el.value.length, el.value.length)
    await press('A3')
    expect(el.value).toBe('0 0 2 4 7 1 ')
    await press('A sharp 3') // B flat
    expect(el.value).toBe('0 0 2 4 7 1 2 ')
    expect(engine.calls.audition).toHaveLength(3)
    expect(engine.calls.audition[2].code).toContain('n("2")')
    expect(engine.calls.audition[2].code).toContain('g:minor')
    expect(status()).toContain('is 2 in G minor')
  })

  it('degrees follow the key and run into the next octave', async () => {
    const { mountIt } = setup('c:major')
    mountIt()
    input().element.setSelectionRange(7, 7)
    await press('C4')
    expect(input().element.value).toBe('0 2 4 7 7 ')
  })

  it('marks the keys outside the scale with an attribute and a text alternative, and does not add them', async () => {
    const { engine, mountIt } = setup('g:minor')
    mountIt()
    await nextTick()
    const off = wrapper.findAll('button[data-off-scale]').map((b) => b.attributes('aria-label'))
    expect(off).toContain('C sharp 3')
    expect(off).toContain('B3')
    expect(off).not.toContain('G3')
    expect(off).not.toContain('A sharp 3')
    const b = wrapper.find('button[aria-label="B3"]')
    const why = document.getElementById(b.attributes('aria-describedby'))
    expect(why.textContent).toContain('Not in the key G minor')
    await press('B3')
    expect(input().element.value).toBe('0 2 4 7')
    expect(status()).toContain('B3 is not in G minor')
    expect(engine.calls.audition).toHaveLength(0)
  })

  it('does not edit a pattern built from pieces', () => {
    setup().mountIt({ t: 'chain', chain: {} })
    expect(input().attributes('readonly')).toBeDefined()
  })
})
