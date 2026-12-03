// The Editor and its piano roll in the real shell, on the mock engine (docs/NOTES-UX.md).
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ShellView from '../../src/views/ShellView.vue'
import { composeApp } from '../../src/app/compose.js'
import { createMockEngine } from '../../src/engine/mock.js'

let wrapper
let app
afterEach(() => {
  wrapper?.unmount()
  app?.dispose()
})

function setup() {
  const engine = createMockEngine()
  app = composeApp({ engine, storage: null })
  wrapper = mount(ShellView, { props: { app }, attachTo: document.body })
  return engine
}
const code = () => wrapper.find('.ns-code__pre').text()
const acidLine = () => code().split('\n').find((l) => l.startsWith('acid:'))
const strip = (name) => wrapper.findAll('section.ns-strip').find((s) => s.find('h3').text() === name)
const press = async (key, target = document.activeElement ?? document.body) => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await nextTick()
}
/** Point the acid notes at a plain pattern the mock can read (the mock does not do "*16"). */
function plainAcid(src = '0 2 4 7') {
  const s = app.store
  const t = s.program.value.children.find((c) => c.type === 'track' && c.label === 'acid')
  s.dispatch('setProp', { nodeId: t.chain.head.id, prop: 'notes', value: { t: 'mini', src } })
  s.commit()
  return t
}

describe('the Editor', () => {
  it('one click on the strip name opens the piano roll; typing writes notes at once', async () => {
    setup()
    await strip('acid').find('.ns-strip__select').trigger('click')
    expect(wrapper.find('[data-testid="piano-roll"]').exists()).toBe(true)
    expect(wrapper.find('.ns-detail h2').text()).toContain('Editor')
    const before = acidLine()
    // The focus is still on the strip's name: the shell passes the note keys on to the roll.
    const name = strip('acid').find('.ns-strip__select').element
    name.focus()
    for (const k of ['a', 's', 'd', 'f']) await press(k)
    expect(acidLine()).not.toBe(before)
    // The mock cannot read "<…>*16", so it starts new steps; the real engine converts (test/app/check-roll.mjs).
    expect(wrapper.find('[data-testid="roll-status"]').text()).toContain('Undo to restore the original pattern.')
    app.store.undo()
    await nextTick()
    expect(acidLine()).toBe(before)
  })

  it('a plain pattern: computer keys write the notes of the key as degrees, and out-of-key notes as note()', async () => {
    setup()
    plainAcid('0 ~ ~ ~')
    await strip('acid').find('button[data-node]').trigger('click') // the Notes tile
    expect(wrapper.find('[data-testid="piano-roll"]').exists()).toBe(true)
    const grid = wrapper.find('[data-testid="roll-grid"]').element
    grid.focus()
    // octave 3: g = G3 (degree 0), h = A3 (1), u = Bb3 (2)
    for (const k of ['g', 'h', 'u']) await press(k, grid)
    expect(acidLine()).toMatch(/^acid: n\("0 1 2 ~/)
    expect(acidLine()).toContain(".scale('g:minor')")
    await press('d', grid) // E3 is not in G minor
    expect(acidLine()).toMatch(/^acid: note\("g3 a3 bb3 e3 ~/)
    expect(acidLine()).not.toContain('.scale(')
    // one run of typing is one undo step
    app.store.undo()
    await nextTick()
    expect(acidLine()).toMatch(/^acid: n\("0 ~ ~ ~"\)/)
  })

  it('Z and X shift the octave of the computer keys', async () => {
    setup()
    plainAcid('~ ~ ~ ~')
    await strip('acid').find('.ns-strip__select').trigger('click')
    const grid = wrapper.find('[data-testid="roll-grid"]').element
    grid.focus()
    await press('x', grid)
    await press('g', grid) // G4: degree 7
    expect(acidLine()).toMatch(/^acid: n\("7 ~/)
    expect(wrapper.find('[data-testid="roll-hints"]').text()).toContain('C4')
  })

  it('arrows move the cursor, Enter toggles, Backspace makes a rest', async () => {
    setup()
    plainAcid('0 ~ ~ ~')
    await strip('acid').find('.ns-strip__select').trigger('click')
    const grid = wrapper.find('[data-testid="roll-grid"]').element
    grid.focus()
    await press('ArrowRight', grid)
    await press('ArrowRight', grid)
    await press('Enter', grid) // the cursor's note (G3) on step 3
    expect(acidLine()).toMatch(/^acid: n\("0 ~ 0 ~/)
    await press('ArrowRight', grid)
    await press('Backspace', grid) // clears step 3
    expect(acidLine()).toMatch(/^acid: n\("0 ~ ~ ~/)
  })

  it('the text line takes note names and degrees; bad words are marked with the reason', async () => {
    setup()
    await strip('acid').find('.ns-strip__select').trigger('click')
    const line = wrapper.find('[data-testid="roll-line"]')
    await line.setValue('g3 bb3 d4 ~ f4')
    await line.trigger('keydown', { key: 'Enter' })
    expect(acidLine()).toBe('acid: n("0 2 4 ~ 6 ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~").scale(\'g:minor\')')
    expect(wrapper.findAll('.ns-roll__cell[data-on]').length).toBe(4)
    await line.setValue('g3 h7 ~')
    await line.trigger('keydown', { key: 'Enter' })
    expect(wrapper.find('[data-testid="roll-problems"]').text()).toContain('h7')
    expect(acidLine()).toContain('"0 2 4 ~ 6')
  })

  it('clicking a cell puts that note on that step', async () => {
    setup()
    plainAcid('~ ~ ~ ~')
    await strip('acid').find('.ns-strip__select').trigger('click')
    const cell = wrapper.find('.ns-roll__row[data-midi="58"] .ns-roll__cell[data-step="4"]') // Bb3, step 5
    await cell.trigger('mousedown', { button: 0 })
    expect(acidLine()).toMatch(/^acid: n\("~ ~ ~ ~ 2 ~/)
    await cell.trigger('mousedown', { button: 0 })
    expect(acidLine()).toMatch(/^acid: n\("(~ ){15}~"\)/)
  })

  it('a drum track shows its step rows in the Editor', async () => {
    setup()
    await strip('kick').find('.ns-strip__select').trigger('click')
    expect(wrapper.find('[data-testid="editor-drum"] .cp-seq').exists()).toBe(true)
  })

  it('a module tile shows the Inspector; the switch goes back to the Editor', async () => {
    setup()
    await strip('acid').findAll('button[data-node]').find((b) => b.text().includes('Filter')).trigger('click')
    expect(wrapper.find('.ns-inspector h2').text()).toBe('Filter')
    const sw = wrapper.find('[data-testid="detail-switch"]')
    await sw.findAll('input').find((i) => i.element.value === 'editor').setValue(true)
    expect(wrapper.find('[data-testid="piano-roll"]').exists()).toBe(true)
  })

  it('Ctrl+B folds the Tree and Palette', async () => {
    setup()
    const work = wrapper.find('.ns-work')
    const was = work.classes().includes('is-left-collapsed')
    await press('b')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, cancelable: true }))
    await nextTick()
    expect(wrapper.find('.ns-work').classes().includes('is-left-collapsed')).toBe(!was)
  })
})
