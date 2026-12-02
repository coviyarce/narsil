import { describe, expect, it, vi } from 'vitest'
import { createMockEngine } from '../../src/engine/mock.js'

const printed = (code) => ({ code, spans: [] })

describe('mock engine: boot and evaluate', () => {
  it('boot resolves and sets booted', async () => {
    const e = createMockEngine()
    expect(e.booted).toBe(false)
    await expect(e.boot()).resolves.toBeUndefined()
    expect(e.booted).toBe(true)
  })

  it('evaluate records the call and returns ok without touching playing', async () => {
    const e = createMockEngine()
    const r = await e.evaluate(printed('s("bd")'), true)
    expect(r).toEqual({ ok: true })
    expect(e.calls.evaluate).toEqual([{ code: 's("bd")', isPlaying: true }])
    expect(e.playing).toBe(false)
  })

  it('evaluate returns a mock error when the code contains ERROR', async () => {
    const e = createMockEngine()
    const r = await e.evaluate(printed('ERROR here'), false)
    expect(r).toEqual({ ok: false, error: { message: 'mock error' } })
  })
})

describe('mock engine: live, tempo and transport', () => {
  it('setLive records the call, stores the value and returns true', () => {
    const e = createMockEngine()
    expect(e.setLive('n1', 'cutoff', 0.4)).toBe(true)
    expect(e.calls.setLive).toEqual([{ nodeId: 'n1', prop: 'cutoff', value: 0.4 }])
    expect(e.live['n1.cutoff']).toBe(0.4)
  })

  it('setTempo records the call', () => {
    const e = createMockEngine()
    e.setTempo(124)
    expect(e.calls.setTempo).toEqual([{ bpm: 124 }])
  })

  it('play sets playing, stop clears it', async () => {
    const e = createMockEngine()
    await e.play()
    expect(e.playing).toBe(true)
    e.stop()
    expect(e.playing).toBe(false)
  })

  it('atNextCycle calls fn asynchronously via setTimeout', async () => {
    const e = createMockEngine()
    const fn = vi.fn()
    e.atNextCycle(fn)
    expect(fn).not.toHaveBeenCalled()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe('mock engine: read-outs', () => {
  it('playingMarks and playheads are empty', () => {
    const e = createMockEngine()
    expect(e.playingMarks()).toEqual([])
    expect(e.playheads()).toEqual({})
  })

  it('readScope fills the buffer with a sine wave', () => {
    const e = createMockEngine()
    const buf = new Float32Array(64)
    e.readScope(buf)
    expect(buf[0]).toBeCloseTo(0)
    expect(buf[16]).toBeCloseTo(1)
    expect(buf[48]).toBeCloseTo(-1)
    expect(Math.max(...buf)).toBeLessThanOrEqual(1)
  })

  it('levels are -12 while playing and -Infinity when stopped', async () => {
    const e = createMockEngine()
    expect(e.levels()).toEqual({ left: -Infinity, right: -Infinity })
    await e.play()
    expect(e.levels()).toEqual({ left: -12, right: -12 })
    e.stop()
    expect(e.levels()).toEqual({ left: -Infinity, right: -Infinity })
  })
})

describe('mock engine: audition', () => {
  it('records the call and resolves', async () => {
    const e = createMockEngine()
    await expect(e.audition(printed('s("hh")'), 2)).resolves.toBeUndefined()
    expect(e.calls.audition).toEqual([{ code: 's("hh")', bars: 2 }])
  })
})

describe('mock engine: voice', () => {
  it('enableMic returns ok and voiceLevel reads -20 afterwards', async () => {
    const e = createMockEngine()
    expect(e.voiceLevel()).toBe(-Infinity)
    expect(await e.enableMic()).toEqual({ ok: true })
    expect(e.voiceLevel()).toBe(-20)
  })

  it('enableMic reports blocked when micBlocked is set and voiceLevel stays silent', async () => {
    const e = createMockEngine({ micBlocked: true })
    expect(await e.enableMic()).toEqual({ ok: false, blocked: true })
    expect(e.voiceLevel()).toBe(-Infinity)
  })

  it('inputs and outputs each return two fake devices', async () => {
    const e = createMockEngine()
    const inputs = await e.inputs()
    const outputs = await e.outputs()
    expect(inputs).toHaveLength(2)
    expect(outputs).toHaveLength(2)
    for (const d of [...inputs, ...outputs]) {
      expect(typeof d.id).toBe('string')
      expect(typeof d.label).toBe('string')
    }
  })

  it('setInput and setOutput record calls, setOutput returns true', async () => {
    const e = createMockEngine()
    await e.setInput('mock-in-2')
    expect(await e.setOutput('mock-out-1')).toBe(true)
    expect(e.calls.setInput).toEqual([{ id: 'mock-in-2' }])
    expect(e.calls.setOutput).toEqual([{ id: 'mock-out-1' }])
  })

  it('setVoiceMode and setVoice record calls', () => {
    const e = createMockEngine()
    e.setVoiceMode('wet')
    e.setVoice('echo', 0.3)
    expect(e.calls.setVoiceMode).toEqual([{ mode: 'wet' }])
    expect(e.calls.setVoice).toEqual([{ prop: 'echo', value: 0.3 }])
  })

  it('onDevicesChange calls subscribers via fireDevicesChange and unsubscribe stops them', () => {
    const e = createMockEngine()
    const a = vi.fn()
    const b = vi.fn()
    const offA = e.onDevicesChange(a)
    e.onDevicesChange(b)
    e.fireDevicesChange()
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
    offA()
    e.fireDevicesChange()
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(2)
  })
})

describe('mock engine: recording', () => {
  it('startRecording and stopRecording toggle recording', async () => {
    const e = createMockEngine()
    e.startRecording()
    expect(e.recording).toBe(true)
    const blob = await e.stopRecording()
    expect(e.recording).toBe(false)
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('audio/webm')
    expect(await blob.text()).toBe('mock')
  })
})

describe('mock engine: voice state, headphones, dispose', () => {
  it('keeps the monitor Off until the headphone warning is acknowledged', () => {
    const e = createMockEngine()
    const seen = []
    const off = e.onVoiceChange((s) => seen.push(s.mode))
    e.setVoiceMode('full')
    expect(e.voiceState()).toMatchObject({ mode: 'off', headphonesAcknowledged: false })
    e.acknowledgeHeadphones()
    expect(e.voiceState()).toMatchObject({ mode: 'full', headphonesAcknowledged: true })
    expect(seen).toEqual(['off', 'full'])
    off()
    e.setVoiceMode('wet')
    expect(seen).toHaveLength(2)
  })
  it('reports the microphone status and turns it off', async () => {
    const e = createMockEngine()
    await e.enableMic()
    expect(e.voiceState().status).toBe('on')
    e.disableMic()
    expect(e.voiceState().status).toBe('off')
    expect(createMockEngine({ micBlocked: true }).voiceState().status).toBe('off')
  })
  it('recordingExtension and dispose', () => {
    const e = createMockEngine()
    expect(e.recordingExtension()).toBe('webm')
    e.dispose()
    expect(e.calls.dispose).toHaveLength(1)
  })
})
