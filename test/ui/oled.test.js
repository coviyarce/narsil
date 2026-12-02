import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import NsCodeReadout from '../../src/components/oled/NsCodeReadout.vue'
import NsScope from '../../src/components/oled/NsScope.vue'
import NsOled from '../../src/components/oled/NsOled.vue'
import { buildSegments, lineGroups } from '../../src/components/oled/segments.js'
import { fixture } from '../pages/c3/fixture.js'

// A frame loop under the test's control: rAF callbacks wait until `frame(t)` runs them.
let queue = []
let wrapper
beforeEach(() => {
  queue = []
  vi.stubGlobal('requestAnimationFrame', (fn) => queue.push(fn))
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.unstubAllGlobals()
})
function frame(t) {
  const run = queue
  queue = []
  run.forEach((fn) => fn(t))
}

function fakeStore(selection = { nodeId: null, prop: null }, errors = {}, playing = false) {
  return {
    state: reactive({ selection: { ...selection }, errors: { ...errors }, playing }),
    program: { value: { meta: { name: 'Trance sketch' }, children: [{ type: 'tempo', bpm: 140 }] } },
    select: vi.fn(function (nodeId, prop = null) {
      this.state.selection.nodeId = nodeId
      this.state.selection.prop = prop
    })
  }
}
function fakeEngine(marks = []) {
  const e = { marks, playingMarks: vi.fn(() => e.marks), readScope: vi.fn((b) => b.fill(0.5)), levels: vi.fn(() => ({ left: -12, right: -80 })) }
  return e
}
const mark = (printed, nodeId, prop) => {
  const span = printed.spans.find((s) => s.nodeId === nodeId && s.prop === prop)
  return { nodeId, span }
}
function setup(over = {}) {
  const printed = over.printed ?? fixture()
  const store = over.store ?? fakeStore()
  const engine = over.engine ?? fakeEngine()
  wrapper = mount(NsCodeReadout, { props: { printed, store, engine, reducedMotion: false, highlightApi: false, ...over.props }, attachTo: document.body, global: over.global })
  return { printed, store, engine }
}
const tok = (text) => wrapper.findAll('.ns-code__tok').find((w) => w.text() === text)

describe('NsCodeReadout rendering', () => {
  it('keeps the code text exactly, as real selectable text', () => {
    const { printed } = setup()
    expect(wrapper.find('pre').element.textContent).toBe(printed.code)
    expect(buildSegments(printed.code, printed.spans).map((s) => s.text).join('')).toBe(printed.code)
    expect(wrapper.find('pre').attributes('aria-hidden')).toBeUndefined()
  })

  it('keeps text exactly for code with no spans, empty code and out-of-range spans', () => {
    expect(buildSegments('a b\n c', []).map((s) => s.text).join('')).toBe('a b\n c')
    expect(buildSegments('', [])).toEqual([])
    expect(buildSegments('abc', [{ from: 1, to: 99, nodeId: 'x', kind: 'name' }]).map((s) => s.text).join('')).toBe('abc')
  })

  it('cuts around newlines and groups the segments by line, long lines included', () => {
    const long = `acid: note("${'0 4 7 9 '.repeat(30)}").s("sawtooth")\n\nkick: s("bd*4")`
    const segs = buildSegments(long, [{ from: 6, to: 20, nodeId: 'a', kind: 'function' }])
    expect(segs.map((s) => s.text).join('')).toBe(long)
    expect(segs.every((s) => s.text === '\n' || !s.text.includes('\n'))).toBe(true)
    const groups = lineGroups(segs)
    expect(groups.map((g) => g.map((i) => segs[i].text).join(''))).toEqual(long.split('\n').map((l, i, a) => (i < a.length - 1 ? l + '\n' : l)))
    expect(lineGroups([])).toEqual([])
  })

  it('renders one block per line (a blank line keeps its height) and keeps textContent equal to the code', () => {
    const long = `acid: note("${'0 4 7 9 '.repeat(30)}").s("sawtooth")\n\nkick: s("bd*4")\n`
    setup({ printed: { code: long, spans: [{ from: 6, to: 40, nodeId: 'n', kind: 'pattern' }] } })
    expect(wrapper.element.querySelector('pre').textContent).toBe(long)
    const lines = wrapper.findAll('.ns-code__line')
    expect(lines).toHaveLength(3)
    expect(lines[0].classes()).toContain('ns-code__line')
    expect(lines[1].text()).toBe('')
    expect(wrapper.findAll('.ns-code__nl')).toHaveLength(3)
  })

  it('colours each token by the kind of its tightest span', () => {
    setup()
    expect(tok('setcpm').classes()).toContain('ns-code__tok--function')
    expect(tok('"<0 4 0 9 7>*16"').classes()).toContain('ns-code__tok--pattern')
    expect(tok('140').classes()).toContain('ns-code__tok--number')
    expect(tok('acid').classes()).toContain('ns-code__tok--label')
  })

  it('is one focus stop with a visually hidden instruction', () => {
    setup()
    const group = wrapper.find('[role="group"]')
    expect(group.attributes('tabindex')).toBe('0')
    expect(wrapper.findAll('[tabindex]').length).toBe(1)
    const hint = wrapper.find(`#${group.attributes('aria-describedby')}`)
    expect(hint.text()).toMatch(/arrow keys/i)
    expect(hint.classes()).toContain('ns-sr-only')
  })
})

describe('NsCodeReadout selection', () => {
  it('a click on a token selects the node of its tightest span', async () => {
    const { store } = setup()
    await tok('"g:minor"').trigger('click')
    expect(store.select).toHaveBeenCalledWith('p1', null)
    await tok('lpf').trigger('click')
    expect(store.select).toHaveBeenLastCalledWith('p3', null)
    await tok('acid').trigger('click')
    expect(store.select).toHaveBeenLastCalledWith('tr1', null)
  })

  it('a click on plain text between nodes selects nothing', async () => {
    const { store } = setup()
    await wrapper.find('pre').trigger('click')
    const plain = wrapper.findAll('.ns-code__tok--plain')[0]
    await plain.trigger('click')
    expect(store.select).not.toHaveBeenCalled()
  })

  it('the selected outline follows the selection, narrows to a property and clears', async () => {
    const { store } = setup()
    expect(wrapper.findAll('.is-selected').length).toBe(0)
    store.select('p2')
    await nextTick()
    const selected = wrapper.findAll('.is-selected')
    expect(selected.map((w) => w.text()).join('')).toBe(".s('supersaw')")
    expect(selected[0].classes()).toContain('is-selected-start')
    expect(selected.at(-1).classes()).toContain('is-selected-end')
    store.select('p1', 'scale')
    await nextTick()
    expect(wrapper.findAll('.is-selected').map((w) => w.text()).join('')).toBe('"g:minor"')
    store.select(null)
    await nextTick()
    expect(wrapper.findAll('.is-selected').length).toBe(0)
  })

  it('scrolls the selected piece into view', async () => {
    const { store } = setup()
    const spy = vi.fn()
    Element.prototype.scrollIntoView = spy
    store.select('p4')
    await nextTick()
    await nextTick()
    expect(spy).toHaveBeenCalled()
    delete Element.prototype.scrollIntoView
  })

  it('arrow keys step through the pieces', async () => {
    const { store } = setup()
    const group = wrapper.find('[role="group"]')
    await group.trigger('keydown', { key: 'ArrowDown' })
    expect(store.select).toHaveBeenLastCalledWith('t1', null)
    await group.trigger('keydown', { key: 'ArrowDown' })
    expect(store.select).toHaveBeenLastCalledWith('p1', null)
    await group.trigger('keydown', { key: 'ArrowUp' })
    expect(store.select).toHaveBeenLastCalledWith('t1', null)
  })
})

describe('NsCodeReadout errors', () => {
  it('paints the node red and prints the word Error in the status row', () => {
    const { printed } = setup({ store: fakeStore(undefined, { p3: 'lpf needs a number.' }) })
    const red = wrapper.findAll('.ns-code__tok.is-error').map((w) => w.text()).join('')
    const p3 = printed.spans.find((s) => s.nodeId === 'p3' && s.kind === 'name')
    expect(red).toBe(printed.code.slice(p3.from, p3.to))
    expect(wrapper.find('[role="status"]').text()).toBe('Error: lpf needs a number.')
  })

  it('an error that names no node still shows in the status row', () => {
    setup({ store: fakeStore(undefined, { '': 'The code did not run.' }) })
    expect(wrapper.findAll('.ns-code__tok.is-error').length).toBe(0)
    expect(wrapper.find('[role="status"]').text()).toContain('Error')
  })
})

describe('NsCodeReadout playing marks (class-toggle fallback)', () => {
  it('toggles classes on the existing token elements without rendering again', async () => {
    const printed = fixture()
    const engine = fakeEngine([])
    const updated = vi.fn()
    setup({ printed, engine, global: { mixins: [{ updated }] } })
    const before = wrapper.findAll('.ns-code__tok').map((w) => w.element)
    updated.mockClear()

    engine.marks = [mark(printed, 'p4', 'rhythm')]
    frame(16)
    expect(wrapper.findAll('.is-playing').map((w) => w.text())).toEqual(['"bd*4"'])
    engine.marks = [mark(printed, 'p5', 'gain'), mark(printed, 'p1', 'scale')]
    frame(32)
    expect(wrapper.findAll('.is-playing').map((w) => w.text()).sort()).toEqual(['.8', '"g:minor"'].sort())
    engine.marks = []
    frame(48)
    expect(wrapper.findAll('.is-playing').length).toBe(0)

    await nextTick()
    expect(updated).not.toHaveBeenCalled()
    expect(wrapper.findAll('.ns-code__tok').map((w) => w.element)).toEqual(before)
  })

  it('keeps the marks when a selection change renders the tokens again', async () => {
    const printed = fixture()
    const engine = fakeEngine([])
    const { store } = setup({ printed, engine })
    engine.marks = [mark(printed, 'p4', 'rhythm')]
    frame(16)
    store.select('p1')
    await nextTick()
    expect(wrapper.findAll('.is-playing').map((w) => w.text())).toEqual(['"bd*4"'])
  })

  it('uses the CSS Custom Highlight API when the browser has it, with no class on the tokens', () => {
    const highlights = new Map()
    vi.stubGlobal('Highlight', class extends Set {})
    vi.stubGlobal('CSS', { highlights })
    const printed = fixture()
    const engine = fakeEngine([])
    setup({ printed, engine, props: { highlightApi: true } })
    engine.marks = [mark(printed, 'p4', 'rhythm')]
    frame(16)
    const hl = highlights.get('ns-playing')
    expect(hl.size).toBe(1)
    const [range] = [...hl]
    expect(range.toString()).toBe('"bd*4"')
    expect(wrapper.findAll('.is-playing').length).toBe(0)
    engine.marks = []
    frame(32)
    expect(hl.size).toBe(0)
  })
})

describe('reduced motion', () => {
  it('the marks update at most 4 times a second', () => {
    const printed = fixture()
    const engine = fakeEngine([])
    setup({ printed, engine, props: { reducedMotion: true } })
    engine.playingMarks.mockClear()
    for (let t = 1000; t < 2000; t += 16) frame(t)
    expect(engine.playingMarks.mock.calls.length).toBeLessThanOrEqual(4)
    expect(engine.playingMarks.mock.calls.length).toBeGreaterThanOrEqual(3)
  })

  it('without reduced motion the marks follow every frame', () => {
    const engine = fakeEngine([])
    setup({ engine })
    engine.playingMarks.mockClear()
    for (let t = 1000; t < 1160; t += 16) frame(t)
    expect(engine.playingMarks.mock.calls.length).toBe(10)
  })

  it('the scope draws at 2 fps under reduced motion', () => {
    const engine = fakeEngine()
    mockCanvas()
    wrapper = mount(NsScope, { props: { engine, reducedMotion: true }, attachTo: document.body })
    engine.readScope.mockClear()
    for (let t = 1000; t < 3000; t += 16) frame(t)
    expect(engine.readScope.mock.calls.length).toBeLessThanOrEqual(4)
    expect(engine.readScope.mock.calls.length).toBeGreaterThanOrEqual(3)
  })
})

function mockCanvas() {
  const calls = []
  const ctx = new Proxy({}, { get: (_, k) => (k === 'calls' ? calls : (...a) => calls.push([k, ...a])), set: () => true })
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ctx)
  return calls
}

describe('NsScope', () => {
  it('draws the waveform from engine.readScope, sized by the device pixel ratio', () => {
    vi.stubGlobal('devicePixelRatio', 2)
    const calls = mockCanvas()
    const engine = fakeEngine()
    wrapper = mount(NsScope, { props: { engine, reducedMotion: false }, attachTo: document.body })
    const canvas = wrapper.find('canvas').element
    Object.defineProperty(canvas, 'clientWidth', { value: 300, configurable: true })
    frame(16)
    expect(engine.readScope).toHaveBeenCalled()
    expect(engine.readScope.mock.calls[0][0]).toBeInstanceOf(Float32Array)
    expect(calls.some((c) => c[0] === 'lineTo')).toBe(true)
    expect(calls.some((c) => c[0] === 'stroke')).toBe(true)
    expect(canvas.style.height).toBe('96px') // the height is fixed, so nothing shifts
    expect(wrapper.find('canvas').attributes('role')).toBe('img')
  })

  it('shares one frame loop with the readout', () => {
    mockCanvas()
    const engine = fakeEngine()
    setup({ engine })
    const scope = mount(NsScope, { props: { engine, reducedMotion: false } })
    expect(queue.length).toBe(1)
    scope.unmount()
  })
})

describe('NsOled', () => {
  it('shows the project name, tempo, state word and the level with Clip', async () => {
    mockCanvas()
    const printed = fixture()
    const engine = fakeEngine()
    const store = fakeStore()
    wrapper = mount(NsOled, { props: { store, engine, printed, keyLabel: 'G min', position: '3.2.1', reducedMotion: false }, attachTo: document.body })
    expect(wrapper.text()).toContain('Trance sketch')
    expect(wrapper.text()).toContain('140 BPM · G min · 3.2.1')
    expect(wrapper.find('.ns-screen__state').text()).toBe('Stop')
    store.state.playing = true
    await nextTick()
    expect(wrapper.find('.ns-screen__state').text()).toBe('Play')
    await wrapper.setProps({ recording: true })
    expect(wrapper.find('.ns-screen__state').text()).toBe('Rec')

    frame(1000)
    expect(wrapper.find('.ns-screen__clip').text()).toBe('OK')
    engine.levels.mockReturnValue({ left: 0, right: -3 })
    frame(1016)
    await nextTick()
    expect(wrapper.find('.ns-screen__clip').text()).toBe('Clip')
    engine.levels.mockReturnValue({ left: -12, right: -12 })
    frame(1100) // within the hold time: still Clip
    await nextTick()
    expect(wrapper.find('.ns-screen__clip').text()).toBe('Clip')
    frame(3000)
    await nextTick()
    expect(wrapper.find('.ns-screen__clip').text()).toBe('OK')
    expect(wrapper.find('.ns-code').exists()).toBe(true)
    expect(wrapper.find('canvas').exists()).toBe(true)
  })
})
