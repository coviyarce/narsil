import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import NsPalette from '../../src/components/palette/NsPalette.vue'
import manifest from '../../src/core/manifest/index.js'
import { createStore } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import { print } from '../../src/core/print/index.js'
import { createProgram, tracksOf } from '../../src/core/tree/index.js'
import { acidSaw, kick909 } from '../../src/core/snippets/index.js'

let wrapper
afterEach(() => wrapper?.unmount())

/** A real store on the real manifest, printer and tree, with the mock engine; the project holds kick and acid. */
function setup() {
  const engine = createMockEngine()
  const template = () => {
    const k = kick909(manifest, createProgram())
    return acidSaw(manifest, k.program).program
  }
  const store = createStore({ engine, manifest, print: (p, mode) => print(p, manifest, mode), storage: null, template })
  wrapper = mount(NsPalette, { props: { store, docsBase: 'https://strudel.cc' }, attachTo: document.body })
  return { store, engine }
}

const settle = async () => { await nextTick(); await nextTick() }
const keyOf = (label) => wrapper.findAll('[data-group] .cp-key').find((k) => k.text() === label)
const press = async (label) => { await keyOf(label).trigger('click'); await settle() }
const addKey = () => wrapper.find('.ns-palette__actions .cp-key')
const status = () => wrapper.find('[role="status"]').text()
const acid = (store) => tracksOf(store.program.value).find((t) => t.label === 'acidsaw')
const names = (store) => tracksOf(store.program.value).map((t) => t.label)

describe('NsPalette', () => {
  it('lists the snippets first in Instruments and kits, then the manifest pieces in their groups', async () => {
    setup()
    const titles = wrapper.findAll('.cp-accordion__header').map((h) => h.text())
    expect(titles).toEqual(['Instruments and kits', 'Change the pattern', 'Shape the sound', 'Space', 'Mix'])
    const first = wrapper.find('[data-group="Instruments and kits"]').findAll('.cp-key').map((k) => k.text())
    expect(first.slice(0, 9)).toEqual(['House kick', '909 kick', '808 kick', 'Hats', 'Clap', 'Acid saw', 'Sub bass', 'Pad', 'Riser'])
    expect(first).toContain('Drum')
  })

  it('focusFilter(text) sets the filter, focuses its input and narrows the keys; focusFilter() keeps the text', async () => {
    setup()
    const input = () => wrapper.find('input[type="search"]')
    await wrapper.vm.focusFilter('echo')
    await settle()
    expect(input().element.value).toBe('echo')
    expect(document.activeElement).toBe(input().element)
    expect(keyOf('Echo')).toBeTruthy()
    expect(keyOf('909 kick')).toBeUndefined()
    document.activeElement.blur()
    await wrapper.vm.focusFilter()
    expect(document.activeElement).toBe(input().element)
    expect(input().element.value).toBe('echo')
  })

  it('the filter prop is v-model:filter: the parent sets it, and typing reports it', async () => {
    setup()
    await wrapper.setProps({ filter: 'hats' })
    await settle()
    expect(wrapper.find('input[type="search"]').element.value).toBe('hats')
    expect(keyOf('Hats')).toBeTruthy()
    expect(keyOf('Clap')).toBeUndefined()
    await wrapper.find('input[type="search"]').setValue('clap')
    expect(wrapper.emitted('update:filter')?.at(-1)).toEqual(['clap'])
  })

  it('pressing a snippet auditions it on an empty project and leaves the program alone', async () => {
    const { store, engine } = setup()
    const before = store.program.value
    await press('Hats')
    expect(engine.calls.audition).toHaveLength(1)
    const { code, bars } = engine.calls.audition[0]
    expect(bars).toBe(1)
    expect(code).toContain('hh')
    expect(code).not.toContain('bd')
    expect(store.program.value).toBe(before)
    expect(status()).toContain('Playing Hats')
  })

  it('pressing a transform with a track selected auditions that track with it, without changing the tree', async () => {
    const { store, engine } = setup()
    store.select(acid(store).id)
    await settle()
    const before = store.program.value
    await press('Reverse')
    expect(engine.calls.audition).toHaveLength(1)
    expect(engine.calls.audition[0].code).toContain('rev')
    expect(engine.calls.audition[0].code).toContain('acidsaw')
    expect(store.program.value).toBe(before)
  })

  it('Add on a snippet puts a new track right after the selected one, as one undo step', async () => {
    const { store } = setup()
    store.select(tracksOf(store.program.value)[0].id)
    await settle()
    await press('Hats')
    await addKey().trigger('click')
    await settle()
    expect(names(store)).toEqual(['kick', 'hats', 'acidsaw'])
    expect(status()).toBe('Added Hats below kick')
    store.undo()
    expect(names(store)).toEqual(['kick', 'acidsaw'])
  })

  it('Add on a module lands on the selected track in its stage (Filter at stage 3)', async () => {
    const { store } = setup()
    const filter = acid(store).chain.links.find((l) => l.piece === 'filter')
    expect(store.dispatch('removePiece', { nodeId: filter.id }).refused).toBeUndefined()
    store.select(acid(store).id)
    await settle()
    await press('Filter')
    await addKey().trigger('click')
    await settle()
    const links = acid(store).chain.links.map((l) => l.piece)
    expect(links).toContain('filter')
    expect(links.at(-1)).toBe('mixer')
    expect(links.indexOf('filter')).toBeGreaterThan(links.indexOf('synth'))
    expect(status()).toBe('Added Filter to acidsaw')
  })

  it('Add on a transform lands in the selected pattern', async () => {
    const { store } = setup()
    const head = acid(store).chain.head
    store.select(head.id)
    await settle()
    const adds = (s) => {
      const v = acid(s).chain.head.props.notes
      return v.t === 'chain' ? v.chain.links.filter((l) => l.piece === 'add').length : 0
    }
    const n = adds(store)
    await press('Add')
    await addKey().trigger('click')
    await settle()
    expect(adds(store)).toBe(n + 1)
  })

  it('Enter twice commits: the second press of the same key adds it', async () => {
    const { store, engine } = setup()
    store.select(tracksOf(store.program.value)[0].id)
    await settle()
    await press('Clap')
    expect(names(store)).toEqual(['kick', 'acidsaw'])
    await press('Clap')
    expect(names(store)).toEqual(['kick', 'clap', 'acidsaw'])
    expect(engine.calls.audition).toHaveLength(1)
  })

  it('disables a piece that does not fit and shows the tree refusal as text and aria-describedby', async () => {
    const { store } = setup()
    store.select(acid(store).id)
    await settle()
    const mixer = keyOf('Mixer')
    expect(mixer.attributes('aria-disabled')).toBe('true')
    const id = mixer.attributes('aria-describedby')
    expect(id).toBeTruthy()
    expect(document.getElementById(id).textContent).toContain('Every track already has a Mixer')
    mixer.element.focus()
    await settle()
    expect(wrapper.find('.ns-palette__reason').text()).toContain('Every track already has a Mixer')
    expect(addKey().attributes('aria-disabled')).toBe('true')
    const before = store.program.value
    await addKey().trigger('click')
    expect(store.program.value).toBe(before)
  })

  it('without a selection, a module is disabled and says to select a track', async () => {
    setup()
    const reason = document.getElementById(keyOf('Filter').attributes('aria-describedby'))
    expect(reason.textContent).toMatch(/Select a track first/)
  })

  it('filters by plain label, Strudel name or alias: "seg" finds Resample', async () => {
    setup()
    await wrapper.find('input[type="search"]').setValue('seg')
    await settle()
    expect(wrapper.findAll('[data-group] .cp-key').map((k) => k.text())).toEqual(['Resample'])
    await wrapper.find('input[type="search"]').setValue('acid')
    await settle()
    expect(wrapper.findAll('[data-group] .cp-key').map((k) => k.text())).toEqual(['Acid saw'])
    await wrapper.find('input[type="search"]').setValue('zzz')
    await settle()
    expect(wrapper.text()).toContain('Nothing matches')
  })

  it('shows the glossary, the Strudel name second and the Docs link third for the focused piece', async () => {
    setup()
    keyOf('Resample').element.focus()
    await settle()
    const d = wrapper.find('.ns-palette__detail')
    expect(d.find('h3').text()).toBe('Resample')
    expect(d.find('.ns-palette__glossary').text()).toContain('Chops the pattern')
    expect(d.find('code').text()).toBe('segment')
    expect(d.find('a').attributes('href')).toBe('https://strudel.cc/learn/time-modifiers/#segment')
  })

  it('moves through the grid with the arrow keys (one tab stop)', async () => {
    setup()
    const panel = wrapper.find('[data-group="Instruments and kits"] [role="grid"]')
    const keys = panel.findAll('.cp-key')
    expect(keys.filter((k) => k.attributes('tabindex') === '0')).toHaveLength(1)
    keys[0].element.focus()
    await keys[0].trigger('keydown', { key: 'ArrowRight' })
    await settle()
    expect(document.activeElement).toBe(keys[1].element)
    await keys[1].trigger('keydown', { key: 'ArrowDown' })
    await settle()
    expect(document.activeElement).toBe(keys[4].element)
    await keys[4].trigger('keydown', { key: 'End' })
    await settle()
    expect(document.activeElement).toBe(keys[5].element)
    await keys[5].trigger('keydown', { key: 'Home', ctrlKey: true })
    await settle()
    expect(document.activeElement).toBe(keys[0].element)
  })
})
