// The mix bus applies a fixed master trim to superdough's destinationGain (headroom, PLAN 5.2) and re-applies it
// when superdough rebuilds that node.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBus, MASTER_TRIM, toDb } from '../../src/engine/bus.js'

class FakeNode {
  constructor() { this.gain = { value: 1 }; this.connected = [] }
  connect(n) { this.connected.push(n); return n }
  disconnect(n) { this.connected = n ? this.connected.filter((x) => x !== n) : [] }
  getFloatTimeDomainData() {}
}
class FakeAnalyser extends FakeNode { constructor(_c, o = {}) { super(); this.fftSize = o.fftSize ?? 2048 } }
class FakeStreamDest extends FakeNode { constructor() { super(); this.stream = {} } }

afterEach(() => vi.unstubAllGlobals())

function setup() {
  for (const n of ['GainNode', 'ChannelSplitterNode', 'ChannelMergerNode']) vi.stubGlobal(n, FakeNode)
  vi.stubGlobal('AnalyserNode', FakeAnalyser)
  vi.stubGlobal('MediaStreamAudioDestinationNode', FakeStreamDest)
  let master = new FakeNode()
  const bus = createBus({ audioContext: { destination: new FakeNode() }, getMaster: () => master })
  return { bus, master: () => master, rebuild: () => { master = new FakeNode() } }
}

describe('master trim', () => {
  it('is about -8 dB, at least 6 dB of headroom', () => {
    expect(toDb(MASTER_TRIM)).toBeLessThanOrEqual(-6)
    expect(toDb(MASTER_TRIM)).toBeGreaterThan(-10)
  })

  it('is set on the master the first time the bus ensures it', () => {
    const { bus, master } = setup()
    expect(master().gain.value).toBe(1)
    expect(bus.ensure()).toBe(true)
    expect(master().gain.value).toBe(MASTER_TRIM)
  })

  it('is set again on a rebuilt master', () => {
    const { bus, master, rebuild } = setup()
    bus.ensure()
    rebuild()
    expect(master().gain.value).toBe(1)
    bus.ensure()
    expect(master().gain.value).toBe(MASTER_TRIM)
  })
})
