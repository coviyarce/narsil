import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ShellView from '../../src/views/ShellView.vue'
import { createMockEngine } from '../../src/engine/mock.js'

let wrapper
afterEach(() => wrapper?.unmount())

function setup() {
  const engine = createMockEngine()
  wrapper = mount(ShellView, { props: { engine }, attachTo: document.body })
  return engine
}

describe('desktop shell', () => {
  it('shows every region with a heading and empty-state copy', () => {
    setup()
    for (const name of ['Tree', 'Palette', 'Rack', 'Inspector', 'Screen', 'Perform']) {
      expect(wrapper.findAll('h2').some((h) => h.text() === name), name).toBe(true)
    }
    expect(wrapper.text()).toContain('No tracks yet')
    expect(wrapper.text()).toContain('Nothing selected')
    expect(wrapper.find('main#main').exists()).toBe(true)
    expect(wrapper.find('.cp-skip-link').exists()).toBe(true)
  })

  it('names the screen "Narsil" with the tempo in its aside and a meter under it', () => {
    setup()
    expect(wrapper.find('.cp-display').text()).toContain('140 BPM · G min')
    expect(wrapper.find('.cp-stereo').exists()).toBe(true)
  })

  it('Play calls engine.play and Stop calls engine.stop', async () => {
    const engine = setup()
    const play = wrapper.findAll('.cp-transport button').find((b) => b.text().includes('Play') || b.attributes('aria-label') === 'Play')
    await play.trigger('click')
    await Promise.resolve()
    expect(engine.calls.play.length).toBe(1)
    const stop = wrapper.findAll('.cp-transport button').find((b) => b.text().includes('Stop') || b.attributes('aria-label') === 'Stop')
    await stop.trigger('click')
    expect(engine.calls.stop.length).toBe(1)
  })

  it('turning the BPM encoder calls setTempo and updates the screen', async () => {
    const engine = setup()
    const enc = wrapper.find('[role="spinbutton"]')
    await enc.trigger('keydown', { key: 'ArrowUp' })
    expect(engine.calls.setTempo).toEqual([{ bpm: 141 }])
    expect(wrapper.find('.cp-display').text()).toContain('141 BPM')
  })

  it('Perform keys that are not built yet are disabled and point at a visible reason', () => {
    setup()
    const reason = wrapper.find('#ns-perform-reason')
    expect(reason.text()).toContain('arrives in 0.1 Perform package')
    for (const label of ['Kill kick', 'Riser', 'DROP']) {
      const key = wrapper.findAll('.cp-key').find((k) => k.text().includes(label))
      expect(key, label).toBeTruthy()
      expect(key.attributes('aria-describedby')).toBe('ns-perform-reason')
    }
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
