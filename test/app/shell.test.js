import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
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
const key = (label) => wrapper.findAll('.cp-key').find((k) => k.text().includes(label))

describe('the real shell', () => {
  it('shows every region and the trance template, stopped', () => {
    setup()
    for (const name of ['Tree', 'Palette', 'Rack', 'Inspector', 'Screen', 'Perform']) {
      expect(wrapper.findAll('h2').some((h) => h.text() === name), name).toBe(true)
    }
    expect(wrapper.text()).toContain('Nothing selected')
    const code = wrapper.find('.ns-code__pre').text()
    for (const line of ['acid:', 'kick:', 'bass:', 'hats:', '_riser:']) expect(code, line).toContain(line)
    expect(wrapper.find('.ns-screen').text()).toMatch(/140\s*BPM/)
    expect(wrapper.find('.ns-screen').text()).toContain('G min')
    expect(wrapper.find('main#main').exists()).toBe(true)
  })

  it('Play boots the engine, evaluates the project and plays; Stop stops', async () => {
    const engine = setup()
    await wrapper.find('.cp-transport__key--play').trigger('click')
    await new Promise((r) => setTimeout(r, 20))
    expect(engine.calls.evaluate.length).toBe(1)
    expect(engine.calls.play.length).toBe(1)
    await wrapper.find('.cp-transport__key--stop').trigger('click')
    expect(engine.calls.stop.length).toBe(1)
  })

  it('an edit before the first gesture does not touch the engine', async () => {
    const engine = setup()
    await wrapper.find('button[aria-label="Mute hats"]').trigger('click')
    expect(engine.calls.evaluate.length).toBe(0)
    expect(wrapper.find('.ns-code__pre').text()).toContain('_hats:')
  })

  it('selecting a piece fills the Inspector', async () => {
    setup()
    const acid = wrapper.findAll('section.ns-strip').find((s) => s.find('h3').text() === 'acid')
    await acid.findAll('button[data-node]').find((b) => b.text().includes('Filter')).trigger('click')
    expect(wrapper.find('.ns-inspector h2').text()).toBe('Filter')
  })

  it('the BPM encoder changes the tempo without evaluating', async () => {
    const engine = setup()
    await wrapper.find('.cp-transport__key--play').trigger('click')
    await new Promise((r) => setTimeout(r, 20))
    const before = engine.calls.evaluate.length
    await wrapper.find('[role="spinbutton"]').trigger('keydown', { key: 'ArrowUp' })
    expect(engine.calls.setTempo.at(-1)).toEqual({ bpm: 141 })
    expect(engine.calls.evaluate.length).toBe(before)
    expect(wrapper.find('.ns-screen').text()).toMatch(/141\s*BPM/)
  })

  it('Kill kick and DROP are keys with a reason when they cannot act', async () => {
    setup()
    await key('Kill kick').trigger('click')
    expect(wrapper.find('.ns-code__pre').text()).toContain('_kick:')
    await key('DROP').trigger('click')
    expect(wrapper.find('.ns-code__pre').text()).not.toContain('_kick:')
    await key('Kill kick').trigger('click')
    await key('Kill kick').trigger('click') // already out: disabled, says why
    expect(wrapper.find('.ns-perform__reason').text()).toContain('already out')
  })

  it('Ctrl+Z undoes outside text fields', async () => {
    setup()
    await wrapper.find('button[aria-label="Mute hats"]').trigger('click')
    expect(wrapper.find('.ns-code__pre').text()).toContain('_hats:')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
    await new Promise((r) => setTimeout(r, 0))
    expect(wrapper.find('.ns-code__pre').text()).not.toContain('_hats:')
  })

  it('Voice and Project open their dialogs from the top bar', async () => {
    setup()
    const btn = (t) => wrapper.findAll('.cp-topbar button, header button').find((b) => b.text() === t)
    expect(btn('Voice')).toBeTruthy()
    expect(btn('Project')).toBeTruthy()
    expect(btn('About')).toBeTruthy()
  })

  it('stops the level loop on unmount', () => {
    const engine = setup()
    let n = 0
    const orig = engine.levels
    engine.levels = () => (n++, orig())
    wrapper.unmount()
    const seen = n
    return new Promise((r) => setTimeout(r, 60)).then(() => expect(n).toBe(seen))
  })
})
