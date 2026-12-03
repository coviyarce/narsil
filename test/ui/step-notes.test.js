import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import NsPropNotes from '../../src/components/props/NsPropNotes.vue'
import NsInspector from '../../src/components/inspector/NsInspector.vue'
import manifest from '../../src/core/manifest/index.js'
import { createStore } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import { print } from '../../src/core/print/index.js'
import { addPiece, createProgram, tracksOf } from '../../src/core/tree/index.js'

let wrapper
afterEach(() => wrapper?.unmount())

const headOf = (store) => tracksOf(store.program.value)[0].chain.head
const flush = async () => {
  await nextTick()
  await nextTick()
}

function setup({ key, notes, engine = createMockEngine() } = {}) {
  const template = () => addPiece(createProgram(), manifest, { pieceId: 'notes' }).program
  const store = createStore({ engine, manifest, print: (p, mode) => print(p, manifest, mode), storage: null, template })
  const id = headOf(store).id
  if (key) store.dispatch('setProp', { nodeId: id, prop: 'key', value: { t: 'name', v: key } })
  if (notes !== undefined) store.dispatch('setProp', { nodeId: id, prop: 'notes', value: { t: 'mini', src: notes } })
  store.history?.commit?.()
  const prop = manifest.byId('notes').props.find((p) => p.name === 'notes')
  const mountIt = () => {
    // The value follows the store, as the Inspector's props do.
    const Host = {
      components: { NsPropNotes },
      props: [],
      setup: () => ({ store, prop, id, engine }),
      computed: { value() { return headOf(store).props.notes } },
      template: '<NsPropNotes :prop="prop" :node-id="id" :value="value" :store="store" :engine="engine" />'
    }
    wrapper = mount(Host, { attachTo: document.body })
    return wrapper
  }
  return { store, engine, mountIt, id }
}

const notesSrc = (store) => headOf(store).props.notes.src
const cell = (step, degree) => wrapper.find(`button[data-step="${step}"][data-degree="${degree}"]`)
const key = (name) => wrapper.find(`.cp-piano button[aria-label="${name}"]`)
async function press(name) {
  const b = key(name)
  expect(b.exists(), name).toBe(true)
  await b.trigger('pointerdown', { button: 0 })
  await b.trigger('pointerup')
}
const status = () => wrapper.find('[data-testid="status"]').text()

describe('Notes property in the Inspector', () => {
  it('shows the step grid directly for a Notes track (no text field first)', () => {
    const { store, mountIt } = setup()
    wrapper = mount(NsInspector, { props: { node: headOf(store), store, manifest, docsBase: 'https://strudel.cc' }, attachTo: document.body })
    expect(wrapper.find('[data-testid="step-notes"]').exists()).toBe(true)
    expect(wrapper.find('[role="grid"]').exists()).toBe(true)
    expect(wrapper.find('.ns-pattern__text').exists()).toBe(false)
    expect(mountIt).toBeTypeOf('function')
  })
})

describe('NsStepNotes', () => {
  it('draws the default "0 2 4 7" as four steps with named rows in G minor', () => {
    const { mountIt } = setup()
    mountIt()
    const labels = wrapper.findAll('[role="rowheader"]').map((r) => r.text())
    expect(labels[0]).toBe('C5')
    expect(labels).toContain('Bb3')
    expect(labels).toContain('G3')
    // degrees 0 2 4 7 on steps 1 to 4
    for (const [step, degree] of [[0, 0], [1, 2], [2, 4], [3, 7]]) {
      expect(cell(step, degree).attributes('aria-pressed'), `${step}`).toBe('true')
    }
    expect(wrapper.findAll('button[aria-pressed="true"][data-step]')).toHaveLength(4)
  })

  it('names each cell by its note and step', () => {
    const { mountIt } = setup()
    mountIt()
    expect(cell(1, 2).attributes('aria-label')).toBe('Bb3, step 2')
  })

  it('a click puts that note on that step and writes mini-notation with rests', async () => {
    const { store, mountIt } = setup({ notes: '0 ~ 3 ~ 7 ~ 5 ~' })
    mountIt()
    await cell(1, 4).trigger('click')
    await flush()
    expect(notesSrc(store)).toBe('0 4 3 ~ 7 ~ 5 ~')
    expect(headOf(store).props.notes.t).toBe('mini')
    expect(cell(1, 4).attributes('aria-pressed')).toBe('true')
  })

  it('a second click on the same note makes the step a rest', async () => {
    const { store, mountIt } = setup({ notes: '0 ~ 3 ~ 7 ~ 5 ~' })
    mountIt()
    await cell(2, 3).trigger('click')
    expect(notesSrc(store)).toBe('0 ~ ~ ~ 7 ~ 5 ~')
    expect(status()).toContain('step 3 is a rest')
  })

  it('one note per step: another row replaces it', async () => {
    const { store, mountIt } = setup({ notes: '0 ~ 3 ~ 7 ~ 5 ~' })
    mountIt()
    await cell(0, 2).trigger('click')
    expect(notesSrc(store)).toBe('2 ~ 3 ~ 7 ~ 5 ~')
    expect(wrapper.findAll('button[aria-pressed="true"][data-step="0"]')).toHaveLength(1)
  })

  it('every edit is one undo step', async () => {
    const { store, mountIt } = setup({ notes: '0 ~ 3 ~ 7 ~ 5 ~' })
    mountIt()
    await cell(1, 4).trigger('click')
    await cell(3, 2).trigger('click')
    expect(notesSrc(store)).toBe('0 4 3 2 7 ~ 5 ~')
    store.undo()
    expect(notesSrc(store)).toBe('0 4 3 ~ 7 ~ 5 ~')
    store.undo()
    expect(notesSrc(store)).toBe('0 ~ 3 ~ 7 ~ 5 ~')
  })

  it('clicking a cell auditions the note (and not when it clears one)', async () => {
    const { engine, mountIt } = setup({ notes: '0 ~ 3 ~' })
    mountIt()
    await cell(1, 4).trigger('click')
    await flush()
    expect(engine.calls.audition).toHaveLength(1)
    expect(engine.calls.audition[0].code).toContain('n("4")')
    await cell(1, 4).trigger('click')
    await flush()
    expect(engine.calls.audition).toHaveLength(1)
  })

  it('a piano key only plays until a step is selected', async () => {
    const { store, engine, mountIt } = setup({ notes: '0 ~ 3 ~' })
    mountIt()
    await press('A3')
    await flush()
    expect(notesSrc(store)).toBe('0 ~ 3 ~')
    expect(engine.calls.audition).toHaveLength(1)
    expect(status()).toContain('Select a step')
  })

  it('a piano key writes the selected step and advances to the next one', async () => {
    const { store, engine, mountIt } = setup({ notes: '~ ~ ~ ~' })
    mountIt()
    await cell(1, 0).trigger('click') // selects step 2 (and writes 0 there)
    expect(notesSrc(store)).toBe('~ 0 ~ ~')
    await press('A3') // degree 1
    expect(notesSrc(store)).toBe('~ 1 ~ ~')
    expect(status()).toContain('Next is step 3')
    await press('A sharp 3') // degree 2, now on step 3
    await press('C4') // degree 3, step 4
    expect(notesSrc(store)).toBe('~ 1 2 3')
    // it wraps to step 1
    await press('D4')
    expect(notesSrc(store)).toBe('4 1 2 3')
    expect(engine.calls.audition.length).toBeGreaterThanOrEqual(5)
    // each key is one undo step
    store.undo()
    expect(notesSrc(store)).toBe('~ 1 2 3')
  })

  it('a piano key outside the key is refused and does not move the selection', async () => {
    const { store, mountIt } = setup({ notes: '~ ~ ~ ~' })
    mountIt()
    await cell(0, 0).trigger('click')
    await press('B3') // B is not in G minor
    expect(status()).toContain('is not in G minor')
    expect(notesSrc(store)).toBe('0 ~ ~ ~')
    await press('A3')
    expect(notesSrc(store)).toBe('1 ~ ~ ~')
  })

  it('the grid keyboard: arrows move, Enter sets, Delete clears, computer keys enter notes', async () => {
    const { store, mountIt } = setup({ notes: '~ ~ ~ ~' })
    mountIt()
    const grid = wrapper.find('[role="grid"]')
    const focused = () => document.activeElement
    cell(0, 0).element.focus()
    await cell(0, 0).trigger('focus')
    await grid.trigger('keydown', { key: 'ArrowRight' })
    await flush()
    expect(focused().dataset.step).toBe('1')
    const row = focused().dataset.rowix
    await grid.trigger('keydown', { key: 'ArrowUp' })
    await flush()
    expect(Number(focused().dataset.rowix)).toBeLessThan(Number(row))
    // Enter or Space is the button's own click
    await focused().click()
    await flush()
    expect(notesSrc(store)).not.toBe('~ ~ ~ ~')
    await grid.trigger('keydown', { key: 'Delete' })
    expect(notesSrc(store)).toBe('~ ~ ~ ~')
    // computer key "s" is Bb3 of the piano's C3 start? a=C3, w=C#3, s=D3: degree -3 in G minor
    await grid.trigger('keydown', { key: 's' })
    await flush()
    expect(notesSrc(store)).toBe('~ -3 ~ ~')
    expect(focused().dataset.step).toBe('2')
    await grid.trigger('keydown', { key: 'Escape' })
    expect(status()).toContain('Step entry is off')
    await grid.trigger('keydown', { key: 'f' }) // F3, plays only
    expect(notesSrc(store)).toBe('~ -3 ~ ~')
  })

  it('a key change re-labels the rows', async () => {
    const { store, id, mountIt } = setup({ notes: '0 2 4 7' })
    mountIt()
    expect(wrapper.findAll('[role="rowheader"]').map((r) => r.text())).toContain('Bb3')
    store.dispatch('setProp', { nodeId: id, prop: 'key', value: { t: 'name', v: 'd:major' } })
    await flush()
    const labels = wrapper.findAll('[role="rowheader"]').map((r) => r.text())
    expect(labels).toContain('F#3')
    expect(labels).not.toContain('Bb3')
    expect(wrapper.text()).toContain('D major')
    expect(cell(0, 0).attributes('aria-label')).toBe('D3, step 1')
  })

  it('shows only the notes of the key, and all of them on request', async () => {
    const { mountIt } = setup()
    mountIt()
    const inKey = wrapper.findAll('[role="row"]').filter((r) => r.find('[role="rowheader"]').exists()).length
    expect(inKey).toBeLessThan(25)
    await wrapper.find('[role="switch"]').trigger('click')
    await flush()
    const all = wrapper.findAll('[role="rowheader"]')
    expect(all).toHaveLength(25)
    const off = wrapper.findAll('[data-off-key] button')
    expect(off.length).toBeGreaterThan(0)
    expect(off[0].attributes('aria-disabled')).toBe('true')
    const before = wrapper.findAll('button[aria-pressed="true"]').length
    await off[0].trigger('click')
    expect(wrapper.findAll('button[aria-pressed="true"]').length).toBe(before)
  })

  it('marks piano keys that are not in the key', () => {
    const { mountIt } = setup()
    mountIt()
    expect(key('B3').attributes('data-off-scale')).toBeDefined()
    expect(key('A3').attributes('data-off-scale')).toBeUndefined()
  })

  it('changes bars and steps through the pickers', async () => {
    const { store, mountIt } = setup({ notes: '0 ~ 3 ~' })
    mountIt()
    const bars2 = wrapper.findAll('input[type="radio"]').find((r) => r.attributes('value') === '2')
    await bars2.setValue(true)
    await flush()
    expect(notesSrc(store)).toBe('<[0 ~ 3 ~] [~ ~ ~ ~]>')
    expect(wrapper.text()).toContain('Bar shown')
    // the second bar can be written
    const second = wrapper.findAll('input[type="radio"]').filter((r) => r.attributes('value') === '1').at(-1)
    await second.setValue(true)
    await flush()
    await cell(5, 4).trigger('click')
    expect(notesSrc(store)).toBe('<[0 ~ 3 ~] [~ 4 ~ ~]>')
  })

  it('shows the playhead step from engine.playheads()', async () => {
    const engine = createMockEngine()
    const { store, id, mountIt } = setup({ notes: '0 2 4 7', engine })
    const trackId = tracksOf(store.program.value)[0].id
    engine.playheads = () => ({ [trackId]: 8 })
    mountIt()
    await new Promise((r) => setTimeout(r, 80))
    await flush()
    const heads = wrapper.findAll('[role="columnheader"][data-playing]')
    expect(heads).toHaveLength(1)
    expect(heads[0].text()).toContain('3')
    expect(cell(2, 4).attributes('data-playing')).toBeDefined()
    expect(cell(1, 2).attributes('data-playing')).toBeUndefined()
    expect(id).toBeTruthy()
  })
})

describe('a pattern the grid cannot show', () => {
  it('shows a pattern with repeats read-only, with the reason and Edit as text', async () => {
    const { store, mountIt } = setup({ notes: '0*2 <2 3> 7' })
    mountIt()
    expect(wrapper.find('[role="grid"]').exists()).toBe(false)
    const locked = wrapper.find('[data-testid="locked"]')
    expect(locked.text()).toContain('0*2 <2 3> 7')
    expect(wrapper.find('[data-testid="reason"]').text()).toContain('cannot show')
    expect(wrapper.find('[data-testid="convert"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="switch-view"]').text()).toBe('Edit as text')
    await wrapper.find('[data-testid="switch-view"]').trigger('click')
    expect(wrapper.find('input').element.value).toBe('0*2 <2 3> 7')
    expect(notesSrc(store)).toBe('0*2 <2 3> 7')
  })

  it('an Add chain shows Convert to steps, which flattens it into one undo step', async () => {
    const { store, id, mountIt } = setup({ notes: '0 2 4 7' })
    const added = store.dispatch('addPiece', { pieceId: 'add', patternOf: { nodeId: id, prop: 'notes' } })
    expect(added.refused).toBeUndefined()
    store.dispatch('setProp', { nodeId: headOf(store).props.notes.chain.links[0].id, prop: 'amount', value: { t: 'mini', src: '<7 5>' } })
    expect(headOf(store).props.notes.t).toBe('chain')
    mountIt()
    expect(wrapper.find('[role="grid"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="locked"]').text()).toContain('0 2 4 7 with add')
    const convert = wrapper.find('[data-testid="convert"]')
    expect(convert.exists()).toBe(true)
    await convert.trigger('click')
    await flush()
    expect(notesSrc(store)).toBe('<[7 9 11 14] [5 7 9 12]>')
    expect(wrapper.find('[role="grid"]').exists()).toBe(true)
    expect(cell(0, 7).attributes('aria-pressed')).toBe('true')
    store.undo()
    await flush()
    expect(headOf(store).props.notes.t).toBe('chain')
    expect(wrapper.find('[data-testid="convert"]').exists()).toBe(true)
  })

  it('an Add chain the grid cannot line up offers only Edit as text, with the reason', () => {
    const { store, id, mountIt } = setup({ notes: '0 2 4 7' })
    store.dispatch('addPiece', { pieceId: 'add', patternOf: { nodeId: id, prop: 'notes' } })
    store.dispatch('setProp', { nodeId: headOf(store).props.notes.chain.links[0].id, prop: 'amount', value: { t: 'mini', src: '1 2' } })
    mountIt()
    expect(wrapper.find('[data-testid="convert"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="reason"]').text()).toContain('do not line up')
    expect(wrapper.find('[data-testid="switch-view"]').exists()).toBe(true)
  })

  it('Edit as text is also reachable from the grid, and back', async () => {
    const { mountIt } = setup({ notes: '0 ~ 3 ~' })
    mountIt()
    const sw = () => wrapper.find('[data-testid="switch-view"]')
    expect(sw().text()).toBe('Edit as text')
    await sw().trigger('click')
    expect(wrapper.find('[role="grid"]').exists()).toBe(false)
    expect(wrapper.find('input').element.value).toBe('0 ~ 3 ~')
    expect(sw().text()).toBe('Edit as steps')
    await sw().trigger('click')
    expect(wrapper.find('[role="grid"]').exists()).toBe(true)
  })
})
