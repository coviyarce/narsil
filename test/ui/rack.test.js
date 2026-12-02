import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import NsRack from '../../src/components/rack/NsRack.vue'
import NsMiniSteps from '../../src/components/rack/NsMiniSteps.vue'
import { macrosFor } from '../../src/components/rack/macros.js'
import { stepsOf, stepsText } from '../../src/components/rack/steps.js'
import { createStore } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import manifest from '../../src/core/manifest/index.js'
import { trance } from '../../src/core/snippets/index.js'
import { tracksOf } from '../../src/core/tree/index.js'

// A stub printer: one line per track, enough for the store to see what changes the code.
function print(program) {
  const lines = tracksOf(program).map((t) => `${t.state === 'mute' ? '_' : t.state === 'solo' ? 'S' : ''}${t.label}: ${t.chain.head.piece}`)
  return { code: lines.join('\n'), spans: [] }
}

/** The mock engine plus the voice parts of the contract the mock does not carry yet. */
function engineWithVoice(options) {
  const engine = createMockEngine(options)
  const listeners = new Set()
  const st = { status: 'off', mode: 'off', headphonesAcknowledged: false }
  const calls = { acknowledge: 0, disableMic: 0 }
  const emit = () => listeners.forEach((cb) => cb({ ...st }))
  const enable = engine.enableMic.bind(engine)
  return Object.assign(engine, {
    vcalls: calls,
    heads: {},
    playheads() {
      return engine.heads
    },
    voiceState: () => ({ ...st }),
    onVoiceChange(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    async enableMic() {
      const r = await enable()
      st.status = r.ok ? 'on' : 'blocked'
      emit()
      return r
    },
    disableMic() {
      calls.disableMic++
      st.status = 'off'
      emit()
    },
    setVoiceMode: ((orig) => (mode) => {
      st.mode = mode
      orig(mode)
    })(engine.setVoiceMode.bind(engine)),
    acknowledgeHeadphones() {
      calls.acknowledge++
      st.headphonesAcknowledged = true
      emit()
    }
  })
}

let wrapper, store, engine
beforeEach(() => {
  engine = engineWithVoice()
  store = createStore({ engine, manifest, print, storage: null, template: () => trance(manifest) })
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  store.dispose()
})

const mountRack = () => {
  wrapper = mount(NsRack, { props: { store, engine }, attachTo: document.body })
  return wrapper
}
const strips = () => wrapper.findAll('section.ns-strip')
const strip = (label) => wrapper.find(`section[aria-label="${label} track"]`)
const trackBy = (label) => tracksOf(store.program.value).find((t) => t.label === label)
const word = (el) => el.find('.cp-status-light').text()

describe('NsRack', () => {
  it('shows one strip per track in code order, then the Voice strip last', () => {
    mountRack()
    const names = strips().map((s) => s.find('h3').text())
    expect(names).toEqual([...tracksOf(store.program.value).map((t) => t.label), 'Voice'])
    expect(names).toEqual(['acid', 'kick', 'bass', 'hats', 'riser', 'Voice'])
  })

  it('is a list of named regions, not a tree', () => {
    mountRack()
    expect(wrapper.find('[role="tree"], [role="treeitem"]').exists()).toBe(false)
    expect(wrapper.findAll('ul > li > section[aria-label]').length).toBe(6)
  })

  it('says Playing, Muted, Solo or Silent next to each name', async () => {
    mountRack()
    expect(word(strip('acid'))).toContain('Playing')
    expect(word(strip('riser'))).toContain('Muted')
    store.dispatch('setTrackState', { trackId: trackBy('kick').id, state: 'solo' })
    await nextTick()
    expect(word(strip('kick'))).toContain('Solo')
    expect(word(strip('acid'))).toContain('Silent')
    expect(word(strip('riser'))).toContain('Muted')
  })

  it('Mute dispatches setTrackState and Mute again turns it back on', async () => {
    mountRack()
    const acid = trackBy('acid').id
    const mute = strip('acid').find('button[aria-label="Mute acid"]')
    expect(mute.attributes('aria-pressed')).toBe('false')
    await mute.trigger('click')
    expect(trackBy('acid').state).toBe('mute')
    expect(strip('acid').find('button[aria-label="Mute acid"]').attributes('aria-pressed')).toBe('true')
    expect(engine.calls.evaluate.at(-1).code).toContain('_acid')
    await strip('acid').find('button[aria-label="Mute acid"]').trigger('click')
    expect(tracksOf(store.program.value).find((t) => t.id === acid).state).toBe('on')
  })

  it('Solo dispatches setTrackState', async () => {
    mountRack()
    await strip('bass').find('button[aria-label="Solo bass"]').trigger('click')
    expect(trackBy('bass').state).toBe('solo')
    expect(engine.calls.evaluate.at(-1).code).toContain('Sbass')
  })

  it('Shift holds the change for the next bar while playing', async () => {
    await store.play()
    const spy = vi.spyOn(engine, 'atNextCycle').mockImplementation(() => {})
    const before = engine.calls.evaluate.length
    mountRack()
    await strip('acid').find('button[aria-label="Mute acid"]').trigger('click', { shiftKey: true })
    expect(trackBy('acid').state).toBe('mute') // the program changes now
    expect(spy).toHaveBeenCalledTimes(1) // the engine waits for the bar
    expect(engine.calls.evaluate.length).toBe(before)
    spy.mock.calls[0][0]()
    expect(engine.calls.evaluate.length).toBe(before + 1)
  })

  it('without Shift a mute is immediate while playing', async () => {
    await store.play()
    const spy = vi.spyOn(engine, 'atNextCycle').mockImplementation(() => {})
    const before = engine.calls.evaluate.length
    mountRack()
    await strip('acid').find('button[aria-label="Mute acid"]').trigger('click')
    expect(spy).not.toHaveBeenCalled()
    expect(engine.calls.evaluate.length).toBe(before + 1)
  })

  describe('macro knobs', () => {
    const knob = (label, prop) => strip(label).find(`[data-prop="${prop}"] [role="slider"]`)

    it('shows two or three small knobs from the snippet hints', () => {
      mountRack()
      const props = strip('acid').findAll('.ns-rack-knob').map((k) => k.attributes('data-prop'))
      expect(props).toEqual(['envelope', 'mix', 'cutoff'])
      for (const t of tracksOf(store.program.value)) {
        const n = macrosFor(t, manifest).length
        expect(n, t.label).toBeGreaterThanOrEqual(2)
        expect(n, t.label).toBeLessThanOrEqual(3)
      }
      expect(strip('acid').find('.cp-knob--sm').exists()).toBe(true)
    })

    it('names a knob with its piece and prints the real value', () => {
      mountRack()
      const k = knob('acid', 'envelope')
      expect(k.attributes('aria-valuetext')).toBe('7.4')
      expect(strip('acid').text()).toContain('Filter envelope')
    })

    it('one drag is one undo step and a live number never evaluates', async () => {
      mountRack()
      const acid = trackBy('acid')
      const filter = acid.chain.links.find((l) => l.piece === 'filter')
      const evaluations = engine.calls.evaluate.length
      const k = knob('acid', 'envelope')
      await k.element.closest('.ns-rack-knob').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      for (let i = 0; i < 4; i++) await knob('acid', 'envelope').trigger('keydown', { key: 'ArrowDown' })
      window.dispatchEvent(new PointerEvent('pointerup'))
      expect(store.state.dragging).toBe(false)
      const now = tracksOf(store.program.value).find((t) => t.id === acid.id).chain.links.find((l) => l.id === filter.id).props.envelope
      expect(now.t).toBe('live')
      expect(now.v).toBeLessThan(7.4)
      expect(engine.calls.setLive.length).toBeGreaterThanOrEqual(1)
      expect(engine.calls.setLive.at(-1)).toMatchObject({ nodeId: filter.id, prop: 'envelope', value: now.v })
      expect(engine.calls.evaluate.length).toBe(evaluations)
      store.undo()
      const back = tracksOf(store.program.value).find((t) => t.id === acid.id).chain.links.find((l) => l.id === filter.id).props.envelope
      expect(back.v).toBe(7.4)
      expect(store.state.canUndo).toBe(false) // the whole drag was a single step
      expect(store.state.canRedo).toBe(true)
    })

    it('a plain number is written through setProp and prints', async () => {
      mountRack()
      const before = engine.calls.evaluate.length
      await knob('acid', 'cutoff').trigger('keydown', { key: 'ArrowUp' })
      const filter = trackBy('acid').chain.links.find((l) => l.piece === 'filter')
      expect(filter.props.cutoff.t).toBe('num')
      expect(filter.props.cutoff.v).toBeGreaterThan(100)
      expect(engine.calls.evaluate.length).toBeGreaterThan(before)
    })
  })

  describe('tiles', () => {
    it('shows one tile per piece in chain order', () => {
      mountRack()
      const acid = trackBy('acid')
      const expected = [acid.chain.head, ...acid.chain.links].map((n) => manifest.byId(n.piece).label)
      const tiles = strip('acid').findAll('.ns-strip__tiles button[data-node]')
      expect(tiles.map((t) => t.text())).toEqual(expected)
      expect(tiles[0].text()).toBe('Notes')
    })

    it('pressing a tile selects that piece', async () => {
      mountRack()
      const filter = trackBy('acid').chain.links.find((l) => l.piece === 'filter')
      const tile = strip('acid').find(`button[data-node="${filter.id}"]`)
      expect(tile.attributes('aria-pressed')).toBe('false')
      await tile.trigger('click')
      expect(store.state.selection.nodeId).toBe(filter.id)
      expect(strip('acid').find(`button[data-node="${filter.id}"]`).attributes('aria-pressed')).toBe('true')
      // Pressing it again keeps it selected.
      await strip('acid').find(`button[data-node="${filter.id}"]`).trigger('click')
      expect(store.state.selection.nodeId).toBe(filter.id)
      expect(store.state.selection.prop).toBe(null)
    })

    it('Add emits { trackId } for its own track', async () => {
      mountRack()
      await strip('hats').find('button[aria-label="Add to hats"]').trigger('click')
      expect(wrapper.emitted('add')).toEqual([[{ trackId: trackBy('hats').id }]])
    })
  })

  describe('mini steps', () => {
    it('are decorative and carry a text alternative', () => {
      mountRack()
      const steps = strip('kick').find('.ns-steps')
      expect(steps.find('.ns-steps__dots').attributes('aria-hidden')).toBe('true')
      expect(steps.findAll('.ns-steps__dot').length).toBe(16)
      expect(steps.find('.ns-steps__text').text()).toMatch(/^kick: \d+ of 16 steps on$/)
      const on = steps.findAll('.ns-steps__dot.is-on').length
      expect(steps.find('.ns-steps__text').text()).toBe(`kick: ${on} of 16 steps on`)
    })

    it('say "4 of 16 steps on" for a four on the floor kick', () => {
      expect(stepsText(stepsOf(trackBy('kick'), manifest))).toBe('4 of 16 steps on')
      mountRack()
      expect(strip('kick').find('.ns-steps__text').text()).toBe('kick: 4 of 16 steps on')
    })

    it('follow the playhead', async () => {
      engine.heads = { [trackBy('kick').id]: 5 }
      mountRack()
      const dots = strip('kick').findAll('.ns-steps__dot')
      expect(dots.map((d) => d.classes('is-head')).indexOf(true)).toBe(5)
      expect(dots.filter((d) => d.classes('is-head')).length).toBe(1)
      expect(strip('acid').findAll('.is-head').length).toBe(0)
    })

    it('read a plain pattern', () => {
      const w = mount(NsMiniSteps, { props: { steps: [true, false, false, false, true, ...Array(11).fill(false)], name: 'x' } })
      expect(w.find('.ns-steps__text').text()).toBe('x: 2 of 16 steps on')
      w.unmount()
    })
  })

  describe('Voice strip', () => {
    const voice = () => wrapper.find('section[aria-label="Voice"]')

    it('turns the microphone on and off', async () => {
      mountRack()
      const key = voice().find('button[aria-label="Voice microphone"]')
      expect(key.attributes('aria-pressed')).toBe('false')
      await key.trigger('click')
      await vi.waitFor(() => expect(engine.calls.enableMic.length).toBe(1))
      await nextTick()
      expect(voice().find('button[aria-label="Voice microphone"]').attributes('aria-pressed')).toBe('true')
      expect(word(voice())).toContain('Live')
      await voice().find('button[aria-label="Voice microphone"]').trigger('click')
      expect(engine.vcalls.disableMic).toBe(1)
    })

    it('says so when the browser blocked the microphone', async () => {
      engine = engineWithVoice({ micBlocked: true })
      store.dispose()
      store = createStore({ engine, manifest, print, storage: null, template: () => trance(manifest) })
      mountRack()
      await voice().find('button[aria-label="Voice microphone"]').trigger('click')
      await vi.waitFor(() => expect(voice().find('[role="status"]:not(.cp-status-light)').exists()).toBe(true))
      await nextTick()
      expect(voice().text()).toContain('blocked')
    })

    it('Wet only goes to the engine through the store', async () => {
      mountRack()
      await voice().find('input[type="radio"][value="wet"]').setValue(true)
      expect(engine.calls.setVoiceMode).toEqual([{ mode: 'wet' }])
      expect(store.program.value.voice.mode).toBe('wet')
    })

    it('asks about headphones once before Full', async () => {
      mountRack()
      await voice().find('input[type="radio"][value="full"]').setValue(true)
      expect(voice().text()).toContain('Use headphones')
      expect(engine.calls.setVoiceMode).toEqual([])
      expect(store.program.value.voice.mode).toBe('off')
      const confirm = voice().findAll('button').find((b) => b.text() === 'I am using headphones')
      await confirm.trigger('click')
      expect(engine.vcalls.acknowledge).toBe(1)
      expect(engine.calls.setVoiceMode).toEqual([{ mode: 'full' }])
      expect(voice().text()).not.toContain('Use headphones')
      // Once acknowledged, Off then Full again does not ask.
      await voice().find('input[type="radio"][value="off"]').setValue(true)
      await voice().find('input[type="radio"][value="full"]').setValue(true)
      expect(voice().text()).not.toContain('Use headphones')
      expect(engine.vcalls.acknowledge).toBe(1)
      expect(engine.calls.setVoiceMode.at(-1)).toEqual({ mode: 'full' })
    })

    it('Cancel leaves the monitor where it was', async () => {
      mountRack()
      await voice().find('input[type="radio"][value="full"]').setValue(true)
      await voice().findAll('button').find((b) => b.text() === 'Cancel').trigger('click')
      expect(engine.vcalls.acknowledge).toBe(0)
      expect(store.program.value.voice.mode).toBe('off')
      expect(voice().text()).not.toContain('Use headphones')
    })

    it('Level, Echo and Space reach the engine with setVoice', async () => {
      mountRack()
      const slider = (name) => voice().find(`[data-prop="${name}"] [role="slider"]`)
      expect(['level', 'echo', 'space'].every((n) => slider(n).exists())).toBe(true)
      await slider('echo').trigger('keydown', { key: 'ArrowUp' })
      await slider('level').trigger('keydown', { key: 'ArrowDown' })
      await slider('space').trigger('keydown', { key: 'End' })
      const byProp = Object.fromEntries(engine.calls.setVoice.map((c) => [c.prop, c.value]))
      expect(byProp.echo).toBeGreaterThan(0.3)
      expect(byProp.level).toBeLessThan(1)
      expect(byProp.space).toBe(1)
      expect(engine.calls.evaluate.filter((e) => e.code.includes('voice')).length).toBe(0)
    })

    it('has a stereo meter fed by the voice level', () => {
      mountRack()
      expect(voice().findAll('[role="meter"]').length).toBe(2)
    })
  })

  it('every control is a native button or slider, and nothing interactive sits inside another', () => {
    mountRack()
    const interactive = 'button, a[href], input, select, textarea, [role="slider"], [role="button"], [tabindex]'
    for (const el of wrapper.element.querySelectorAll(interactive)) {
      expect(el.parentElement.closest('button, a[href], [role="button"]'), el.outerHTML.slice(0, 80)).toBe(null)
      expect(el.querySelector('button, a[href], input, select, [role="slider"]'), el.outerHTML.slice(0, 80)).toBe(null)
    }
    expect(wrapper.element.querySelectorAll('button').length).toBeGreaterThan(20)
    // No positive tabindex: the tab order is the document order.
    expect([...wrapper.element.querySelectorAll('[tabindex]')].every((e) => Number(e.getAttribute('tabindex')) <= 0)).toBe(true)
  })
})
