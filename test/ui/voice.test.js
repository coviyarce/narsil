import { afterEach, describe, expect, it } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import NsVoicePanel from '../../src/components/voice/NsVoicePanel.vue'
import { STATUS_TEXT, MODE_TEXT, OUTPUT_UNSUPPORTED } from '../../src/components/voice/voiceText.js'
import { createStore } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import manifest from '../../src/core/manifest/index.js'
import { trance } from '../../src/core/snippets/index.js'
import { tracksOf } from '../../src/core/tree/index.js'

const print = (program) => ({ code: tracksOf(program).map((t) => t.label).join('\n'), spans: [] })

/** The mock engine, with a voice state the test can set from outside. */
function setup(options) {
  const engine = createMockEngine(options)
  const mockVoiceState = engine.voiceState.bind(engine)
  const mockOnVoiceChange = engine.onVoiceChange.bind(engine)
  const listeners = new Set()
  let forced = null
  Object.assign(engine, {
    voiceState: () => forced ?? mockVoiceState(),
    onVoiceChange(cb) {
      listeners.add(cb)
      const off = mockOnVoiceChange((s) => {
        forced = null
        cb(s)
      })
      return () => {
        listeners.delete(cb)
        off()
      }
    },
    force(state) {
      forced = { mode: 'off', headphonesAcknowledged: false, ...state }
      listeners.forEach((cb) => cb(forced))
    }
  })
  const store = createStore({ engine, manifest, print, storage: null, template: () => trance(manifest) })
  return { engine, store }
}

const wrappers = []
function open(options, engineTweaks) {
  const s = setup(options)
  engineTweaks?.(s.engine)
  const wrapper = mount(NsVoicePanel, { props: { store: s.store, engine: s.engine, modelValue: true }, attachTo: document.body })
  wrappers.push(wrapper)
  return { ...s, wrapper }
}
afterEach(() => {
  while (wrappers.length) wrappers.pop().unmount()
})

const html = (w) => document.body.textContent.replace(/\s+/g, ' ')
const buttonByText = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === t)

describe('Voice panel states (plain words)', () => {
  it('off: says so and offers one button, with no custom pre-permission step', async () => {
    const { engine } = open()
    expect(html()).toContain(STATUS_TEXT.off)
    expect(buttonByText('Turn on microphone')).toBeTruthy()
    expect(engine.calls.enableMic.length).toBe(0)
    expect(document.body.querySelector('select')).toBeNull() // pickers wait for the grant
  })

  it('the one button calls enableMic straight away (the browser asks, not Narsil)', async () => {
    const { engine } = open()
    buttonByText('Turn on microphone').click()
    await flushPromises()
    expect(engine.calls.enableMic.length).toBe(1)
    expect(html()).toContain(STATUS_TEXT.on)
    expect(buttonByText('Turn off microphone')).toBeTruthy()
  })

  it('asking: tells the user to answer the browser, button disabled', async () => {
    const { engine } = open()
    engine.force({ status: 'asking' })
    await flushPromises()
    expect(html()).toContain(STATUS_TEXT.asking)
    expect(buttonByText('Turn on microphone').getAttribute('aria-disabled') === 'true' || buttonByText('Turn on microphone').disabled).toBe(true)
  })

  it('blocked: points to the lock icon and site settings, with no retry button', async () => {
    const { engine } = open({ micBlocked: true })
    buttonByText('Turn on microphone').click()
    await flushPromises()
    expect(engine.voiceState().status).toBe('blocked')
    expect(html()).toContain('lock icon')
    expect(html()).toContain('site settings')
    expect(buttonByText('Try again')).toBeUndefined()
    expect(buttonByText('Turn on microphone')).toBeUndefined()
  })

  it('notfound: says no microphone was found and lets the user try again', async () => {
    const { engine } = open()
    engine.force({ status: 'notfound' })
    await flushPromises()
    expect(html()).toContain('No microphone was found')
    expect(buttonByText('Try again')).toBeTruthy()
  })

  it('error: says it could not be turned on, and shows the engine reason when there is one', async () => {
    const { engine } = open()
    engine.force({ status: 'error' })
    await flushPromises()
    expect(html()).toContain(STATUS_TEXT.error)
    engine.force({ status: 'error', message: 'Another app is using the microphone.' })
    await flushPromises()
    expect(html()).toContain('Another app is using the microphone.')
  })

  it('turning it off calls disableMic', async () => {
    const { engine } = open()
    buttonByText('Turn on microphone').click()
    await flushPromises()
    buttonByText('Turn off microphone').click()
    await flushPromises()
    expect(engine.calls.disableMic.length).toBe(1)
    expect(html()).toContain(STATUS_TEXT.off)
  })
})

describe('Voice panel devices', () => {
  async function on(opts, tweak) {
    const o = open(opts, tweak)
    buttonByText('Turn on microphone').click()
    await flushPromises()
    return o
  }

  it('lists inputs and outputs by label and calls setInput / setOutput', async () => {
    const { engine } = await on()
    const [input, output] = document.body.querySelectorAll('select')
    expect([...input.options].map((o) => o.textContent.trim())).toEqual(['Mock microphone 1', 'Mock microphone 2'])
    expect([...output.options].map((o) => o.textContent.trim())).toEqual(['Mock speakers 1', 'Mock speakers 2'])
    input.value = 'mock-in-2'
    input.dispatchEvent(new Event('change', { bubbles: true }))
    output.value = 'mock-out-2'
    output.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    expect(engine.calls.setInput).toEqual([{ id: 'mock-in-2' }])
    expect(engine.calls.setOutput).toEqual([{ id: 'mock-out-2' }])
  })

  it('says so when the browser cannot choose an output device', async () => {
    const { engine } = await on(undefined, (e) => {
      e.setOutput = async () => false
    })
    const output = document.body.querySelectorAll('select')[1]
    output.value = 'mock-out-2'
    output.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    expect(html()).toContain(OUTPUT_UNSUPPORTED)
    expect(engine).toBeTruthy()
  })

  it('refreshes the lists on a device change', async () => {
    const { engine } = await on()
    engine.inputs = async () => [{ id: 'usb', label: 'USB interface' }]
    engine.fireDevicesChange()
    await flushPromises()
    const input = document.body.querySelectorAll('select')[0]
    expect([...input.options].map((o) => o.textContent.trim())).toEqual(['USB interface'])
  })
})

describe('Voice panel monitor', () => {
  it('Wet only goes straight to the program and the engine', async () => {
    const { store, engine } = open()
    document.body.querySelector('input[type=radio][value=wet]').click()
    await flushPromises()
    expect(store.program.value.voice.mode).toBe('wet')
    expect(engine.calls.setVoiceMode.at(-1)).toEqual({ mode: 'wet' })
    expect(html()).toContain(MODE_TEXT.wet)
  })

  it('Full needs the headphone warning, then acknowledgeHeadphones, then Full', async () => {
    const { store, engine } = open()
    document.body.querySelector('input[type=radio][value=full]').click()
    await flushPromises()
    expect(store.program.value.voice.mode).toBe('off')
    expect(html()).toContain('With speakers the microphone hears itself and howls.')
    expect(engine.calls.acknowledgeHeadphones.length).toBe(0)
    buttonByText('I am using headphones').click()
    await flushPromises()
    expect(engine.calls.acknowledgeHeadphones.length).toBe(1)
    expect(store.program.value.voice.mode).toBe('full')
    expect(html()).not.toContain('With speakers the microphone hears itself')
  })

  it('Cancel leaves the monitor as it was', async () => {
    const { store, engine } = open()
    document.body.querySelector('input[type=radio][value=full]').click()
    await flushPromises()
    buttonByText('Cancel').click()
    await flushPromises()
    expect(store.program.value.voice.mode).toBe('off')
    expect(engine.calls.acknowledgeHeadphones.length).toBe(0)
  })

  it('after the warning was confirmed once, Full is immediate', async () => {
    const { store, engine } = open()
    engine.acknowledgeHeadphones()
    await flushPromises()
    document.body.querySelector('input[type=radio][value=full]').click()
    await flushPromises()
    expect(store.program.value.voice.mode).toBe('full')
    expect(html()).not.toContain('With speakers the microphone hears itself')
  })
})
