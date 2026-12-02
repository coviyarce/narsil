import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import NsInspector from '../../src/components/inspector/NsInspector.vue'
import NsPropEnum from '../../src/components/props/NsPropEnum.vue'
import NsPropScale from '../../src/components/props/NsPropScale.vue'
import NsPropTrackref from '../../src/components/props/NsPropTrackref.vue'
import NsPropSound from '../../src/components/props/NsPropSound.vue'
import NsPropKit from '../../src/components/props/NsPropKit.vue'
import NsPropRaw from '../../src/components/props/NsPropRaw.vue'
import manifest from '../../src/core/manifest/index.js'
import { createStore } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import { addPiece, createPiece, createProgram, tracksOf, walk } from '../../src/core/tree/index.js'

let wrapper
afterEach(() => wrapper?.unmount())

/** A stub printer: the store only needs something to hand the engine; the editors print through the real printer. */
const stubPrint = () => ({ code: '' })

/**
 * A project with two drum tracks (the second is a duck target for the first), a drive and a synth on the first,
 * and a notes track: every editor below has a real piece to edit.
 */
function template() {
  let p = createProgram()
  p = addPiece(p, manifest, { pieceId: 'drum' }).program
  p = addPiece(p, manifest, { pieceId: 'drum' }).program
  const first = tracksOf(p)[0]
  p = addPiece(p, manifest, { pieceId: 'drive', trackId: first.id }).program
  p = addPiece(p, manifest, { pieceId: 'synth', trackId: first.id }).program
  p = addPiece(p, manifest, { pieceId: 'notes' }).program
  return p
}

function realStore(tpl = template) {
  const engine = createMockEngine()
  const store = createStore({ engine, manifest, print: stubPrint, storage: null, template: tpl })
  return { store, engine }
}

/** The node of a piece in track number `index` (0 is the first track), as the store holds it now. */
function nodeOf(store, pieceId, index = 0) {
  const program = store.program.value
  const track = tracksOf(program)[index]
  return [...walk(program, manifest)].find((f) => f.node.type === 'piece' && f.node.piece === pieceId && f.track?.id === track.id)?.node
}

/** The node of a piece anywhere in the project (for pieces that live on a track of their own). */
function anyNode(store, pieceId) {
  return [...walk(store.program.value, manifest)].find((f) => f.node.type === 'piece' && f.node.piece === pieceId)?.node
}

const propOf = (pieceId, name) => manifest.byId(pieceId).props.find((p) => p.name === name)
const settle = async () => {
  await nextTick()
  await nextTick()
}
const spyOnDispatch = (store) => vi.spyOn(store, 'dispatch')

function mountEditor(Component, prop, node, store, extra = {}) {
  wrapper = mount(Component, {
    props: { prop, nodeId: node.id, value: node.props?.[prop.name], store, docsHref: 'https://strudel.cc/learn/x/', ...extra },
    attachTo: document.body
  })
  return wrapper
}

describe('NsPropEnum', () => {
  it('a real enum with more than 8 options (drive Type) is a select, and dispatches the chosen name', async () => {
    const { store } = realStore()
    const node = anyNode(store, 'drive')
    const dispatch = spyOnDispatch(store)
    mountEditor(NsPropEnum, propOf('drive', 'type'), node, store)
    expect(wrapper.find('[role="slider"]').exists()).toBe(false)
    expect(wrapper.find('label').text()).toBe('Type')
    expect(wrapper.find('.ns-prop__label').exists()).toBe(false)
    expect(wrapper.find('.ns-prop__title').text()).toContain('distorttype')
    expect(wrapper.find('.ns-prop__title').text()).toContain('Docs')
    await wrapper.find('select').setValue('asym')
    expect(dispatch).toHaveBeenCalledWith('setProp', { nodeId: node.id, prop: 'type', value: { t: 'name', v: 'asym' } }, { coalesce: false })
    expect(anyNode(store, 'drive').props.type).toEqual({ t: 'name', v: 'asym' })
  })

  it('renders a detented knob for 8 options or fewer and dispatches the chosen name', async () => {
    const options = ['a', 'b', 'c', 'd'].map((v) => ({ value: v, label: v.toUpperCase() }))
    const prop = { name: 'shape', label: 'Shape', method: 'shape', type: 'enum', default: 'a', options }
    const store = { dispatch: vi.fn(), beginDrag: vi.fn(), endDrag: vi.fn() }
    mountEditor(NsPropEnum, prop, { id: 'n8', props: {} }, store)
    expect(wrapper.find('select').exists()).toBe(false)
    const knob = wrapper.find('[role="slider"]')
    expect(knob.attributes('aria-valuetext')).toBe('A')
    await knob.trigger('keydown', { key: 'End' })
    expect(store.dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: 'n8', prop: 'shape', value: { t: 'name', v: 'd' } }, { coalesce: false })
    expect(store.beginDrag).not.toHaveBeenCalled()
  })

  it('a knob drag begins once, coalesces its changes and ends once on release', async () => {
    const options = ['a', 'b', 'c', 'd'].map((v) => ({ value: v, label: v.toUpperCase() }))
    const prop = { name: 'shape', label: 'Shape', method: 'shape', type: 'enum', default: 'a', options }
    const store = { dispatch: vi.fn(), beginDrag: vi.fn(), endDrag: vi.fn() }
    mountEditor(NsPropEnum, prop, { id: 'n8', props: {} }, store)
    await wrapper.find('.ns-prop__controls').trigger('pointerdown', { button: 0 })
    expect(store.beginDrag).toHaveBeenCalledTimes(1)
    await wrapper.find('[role="slider"]').trigger('keydown', { key: 'ArrowUp' })
    expect(store.dispatch.mock.calls.at(-1)[2]).toEqual({ coalesce: true })
    expect(store.endDrag).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('pointerup'))
    window.dispatchEvent(new Event('pointerup'))
    expect(store.endDrag).toHaveBeenCalledTimes(1)
    expect(store.beginDrag).toHaveBeenCalledTimes(1)
  })

  it('renders a select above 8 options and dispatches the chosen name', async () => {
    const options = Array.from({ length: 9 }, (_, i) => ({ value: `o${i}`, label: `Option ${i}` }))
    const prop = { name: 'mode', label: 'Mode', method: 'mode', type: 'enum', default: 'o0', options }
    const store = { dispatch: vi.fn() }
    mountEditor(NsPropEnum, prop, { id: 'n9' }, store)
    const select = wrapper.find('select')
    expect(select.exists()).toBe(true)
    expect(wrapper.find('[role="slider"]').exists()).toBe(false)
    await select.setValue('o4')
    expect(store.dispatch).toHaveBeenCalledWith('setProp', { nodeId: 'n9', prop: 'mode', value: { t: 'name', v: 'o4' } }, { coalesce: false })
  })
})

describe('NsPropScale', () => {
  it('shows the root and mode of a real scale and writes a g:minor style value', async () => {
    const { store } = realStore()
    const node = anyNode(store, 'notes')
    const dispatch = spyOnDispatch(store)
    mountEditor(NsPropScale, propOf('notes', 'key'), node, store)
    const [root, mode] = wrapper.findAll('select')
    expect(wrapper.find('.ns-prop__value').text()).toBe('G minor')
    expect(root.element.value).toBe('G')
    expect(mode.element.value).toBe('minor')
    expect(wrapper.find('.ns-prop__title').text()).toContain('scale')
    await root.setValue('D#')
    expect(dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: node.id, prop: 'key', value: { t: 'name', v: 'd#:minor' } })
    await wrapper.setProps({ value: anyNode(store, 'notes').props.key })
    expect(wrapper.find('.ns-prop__value').text()).toBe('D# minor')
    await mode.setValue('harmonic minor')
    expect(dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: node.id, prop: 'key', value: { t: 'name', v: 'd#:harmonic:minor' } })
    expect(anyNode(store, 'notes').props.key).toEqual({ t: 'name', v: 'd#:harmonic:minor' })
  })

  it('reads a colon-spelled two-word mode back into its spaced name', () => {
    const store = { dispatch: vi.fn() }
    mountEditor(NsPropScale, propOf('notes', 'key'), { id: 'n1', props: { key: { t: 'name', v: 'g:minor:pentatonic' } } }, store)
    expect(wrapper.find('.ns-prop__value').text()).toBe('G minor pentatonic')
    expect(wrapper.findAll('select')[0].element.value).toBe('G')
    expect(wrapper.findAll('select')[1].element.value).toBe('minor pentatonic')
  })

  it('a stored root outside the list stays selectable and is not lost', () => {
    const store = { dispatch: vi.fn() }
    mountEditor(NsPropScale, propOf('notes', 'key'), { id: 'n1', props: { key: { t: 'name', v: 'bb:dorian' } } }, store)
    expect(wrapper.find('.ns-prop__value').text()).toBe('BB dorian')
    const rootOptions = wrapper.findAll('select')[0].findAll('option').map((o) => o.element.value)
    expect(rootOptions).toContain('bb')
    expect(wrapper.findAll('select')[0].element.value).toBe('bb')
  })

  it('a stored mode outside the list stays selectable and is not lost', () => {
    const store = { dispatch: vi.fn() }
    mountEditor(NsPropScale, propOf('notes', 'key'), { id: 'n1', props: { key: { t: 'name', v: 'g:aeolian' } } }, store)
    const modeOptions = wrapper.findAll('select')[1].findAll('option').map((o) => o.element.value)
    expect(modeOptions).toContain('aeolian')
    expect(wrapper.findAll('select')[1].element.value).toBe('aeolian')
  })

  it('offers every mode in the list', () => {
    const store = { dispatch: vi.fn() }
    mountEditor(NsPropScale, propOf('notes', 'key'), { id: 'n1', props: {} }, store)
    const modes = wrapper.findAll('select')[1].findAll('option').map((o) => o.element.value)
    expect(modes).toEqual([
      'major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian',
      'harmonic minor', 'melodic minor', 'minor pentatonic', 'major pentatonic'
    ])
    const roots = wrapper.findAll('select')[0].findAll('option').map((o) => o.element.value)
    expect(roots).toEqual(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])
  })
})

describe('NsPropTrackref', () => {
  it('lists the other tracks by display name and writes a track reference', async () => {
    const { store } = realStore()
    const mixer = nodeOf(store, 'mixer', 0)
    const others = tracksOf(store.program.value).slice(1)
    const dispatch = spyOnDispatch(store)
    mountEditor(NsPropTrackref, propOf('mixer', 'duckTarget'), mixer, store)
    const select = wrapper.find('select')
    const values = select.findAll('option').map((o) => o.element.value)
    expect(values).toEqual(['', ...others.map((t) => t.id)])
    expect(select.findAll('option')[0].text()).toBe('None')
    expect(select.findAll('option')[1].text()).toBe(store.program.value.meta.displayNames[others[0].id] ?? others[0].label)
    await select.setValue(others[0].id)
    expect(dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: mixer.id, prop: 'duckTarget', value: { t: 'track', ref: others[0].id } })
    expect(nodeOf(store, 'mixer', 0).props.duckTarget).toEqual({ t: 'track', ref: others[0].id })
  })

  it('None removes the key from the node', async () => {
    const { store } = realStore()
    const mixer = nodeOf(store, 'mixer', 0)
    const other = tracksOf(store.program.value)[1]
    store.dispatch('setProp', { nodeId: mixer.id, prop: 'duckTarget', value: { t: 'track', ref: other.id } })
    const dispatch = spyOnDispatch(store)
    mountEditor(NsPropTrackref, propOf('mixer', 'duckTarget'), nodeOf(store, 'mixer', 0), store)
    expect(wrapper.find('select').element.value).toBe(other.id)
    await wrapper.find('select').setValue('')
    expect(dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: mixer.id, prop: 'duckTarget', value: null })
    expect('duckTarget' in nodeOf(store, 'mixer', 0).props).toBe(false)
  })

  it('never offers the track that holds the node itself', () => {
    const { store } = realStore()
    const mixer = nodeOf(store, 'mixer', 0)
    const own = tracksOf(store.program.value)[0]
    mountEditor(NsPropTrackref, propOf('mixer', 'duckTarget'), mixer, store)
    expect(wrapper.find('select').findAll('option').map((o) => o.element.value)).not.toContain(own.id)
    expect(wrapper.find('select').findAll('option')).toHaveLength(3)
  })
})

describe('NsPropSound', () => {
  it('steps the encoder through the sound names, prints the name and dispatches it', async () => {
    const { store } = realStore()
    const synth = anyNode(store, 'synth')
    const dispatch = spyOnDispatch(store)
    mountEditor(NsPropSound, propOf('synth', 'wave'), synth, store)
    expect(wrapper.find('.ns-prop__value').text()).toBe('sawtooth')
    const encoder = wrapper.find('[role="spinbutton"]')
    expect(encoder.attributes('aria-valuetext')).toBe('sawtooth')
    await encoder.trigger('keydown', { key: 'ArrowUp' })
    await settle()
    expect(dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: synth.id, prop: 'wave', value: { t: 'name', v: 'square' } }, { coalesce: false })
    expect(anyNode(store, 'synth').props.wave).toEqual({ t: 'name', v: 'square' })
  })

  it('both keyboard directions step one sound and wrap past either end', async () => {
    const store = { dispatch: vi.fn(), beginDrag: vi.fn(), endDrag: vi.fn() }
    mountEditor(NsPropSound, propOf('synth', 'wave'), { id: 'n2', props: {} }, store)
    const encoder = wrapper.find('[role="spinbutton"]')
    await encoder.trigger('keydown', { key: 'ArrowUp' })
    expect(store.dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: 'n2', prop: 'wave', value: { t: 'name', v: 'square' } }, { coalesce: false })
    await encoder.trigger('keydown', { key: 'ArrowDown' })
    expect(store.dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: 'n2', prop: 'wave', value: { t: 'name', v: 'supersaw' } }, { coalesce: false })
  })

  it('a turn during a drag begins once, coalesces and ends once on release', async () => {
    const store = { dispatch: vi.fn(), beginDrag: vi.fn(), endDrag: vi.fn() }
    mountEditor(NsPropSound, propOf('synth', 'wave'), { id: 'n3', props: {} }, store)
    await wrapper.find('.ns-prop__controls').trigger('pointerdown', { button: 0 })
    expect(store.beginDrag).toHaveBeenCalledTimes(1)
    await wrapper.find('[role="spinbutton"]').trigger('keydown', { key: 'ArrowUp' })
    expect(store.dispatch.mock.calls.at(-1)[2]).toEqual({ coalesce: true })
    expect(store.endDrag).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('pointerup'))
    window.dispatchEvent(new Event('pointerup'))
    expect(store.endDrag).toHaveBeenCalledTimes(1)
  })

  it('Audition plays the project for one bar and leaves the project unchanged', async () => {
    const { store, engine } = realStore()
    const before = store.program.value
    mountEditor(NsPropSound, propOf('synth', 'wave'), anyNode(store, 'synth'), store)
    await wrapper.findAll('button').find((b) => b.text() === 'Audition').trigger('click')
    await settle()
    expect(engine.calls.audition).toHaveLength(1)
    expect(engine.calls.audition[0].bars).toBe(1)
    expect(engine.calls.audition[0].code).toContain("'sawtooth'")
    expect(store.program.value).toBe(before)
    expect(wrapper.find('[role="status"]').text()).toBe('Playing the project for one bar.')
  })
})

describe('NsPropKit', () => {
  it('selects a real kit and dispatches the name; None is the empty name', async () => {
    const { store } = realStore()
    const drum = nodeOf(store, 'drum', 0)
    const dispatch = spyOnDispatch(store)
    mountEditor(NsPropKit, propOf('drum', 'kit'), drum, store)
    const select = wrapper.find('select')
    expect(select.findAll('option').map((o) => o.text())).toEqual(['None', 'Roland TR-909', 'Roland TR-808'])
    await select.setValue('RolandTR909')
    expect(dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: drum.id, prop: 'kit', value: { t: 'name', v: 'RolandTR909' } })
    expect(nodeOf(store, 'drum', 0).props.kit).toEqual({ t: 'name', v: 'RolandTR909' })
    await wrapper.setProps({ value: nodeOf(store, 'drum', 0).props.kit })
    await wrapper.find('select').setValue('')
    expect(dispatch).toHaveBeenLastCalledWith('setProp', { nodeId: drum.id, prop: 'kit', value: { t: 'name', v: '' } })
  })

  it('Audition plays the project for one bar and leaves the project unchanged', async () => {
    const { store, engine } = realStore()
    const before = store.program.value
    mountEditor(NsPropKit, propOf('drum', 'kit'), nodeOf(store, 'drum', 0), store)
    await wrapper.findAll('button').find((b) => b.text() === 'Audition').trigger('click')
    await settle()
    expect(engine.calls.audition).toHaveLength(1)
    expect(engine.calls.audition[0].bars).toBe(1)
    expect(store.program.value).toBe(before)
    expect(wrapper.find('[role="status"]').text()).toBe('Playing the project for one bar.')
  })
})

describe('NsPropRaw', () => {
  it('shows the code read-only, opens a textarea on Edit, and Save dispatches a raw Value', async () => {
    const store = { dispatch: vi.fn() }
    const node = { id: 'n5', props: { code: { t: 'raw', src: 'hush()' } } }
    const prop = { name: 'code', label: 'Code', method: 'code', type: 'raw' }
    mountEditor(NsPropRaw, prop, node, store)
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.text()).toContain('hush()')
    await wrapper.findAll('button').find((b) => b.text() === 'Edit').trigger('click')
    const area = wrapper.find('textarea')
    expect(area.element.value).toBe('hush()')
    await area.setValue('silence')
    await wrapper.findAll('button').find((b) => b.text() === 'Save').trigger('click')
    expect(store.dispatch).toHaveBeenCalledWith('setProp', { nodeId: 'n5', prop: 'code', value: { t: 'raw', src: 'silence' } })
    expect(wrapper.find('textarea').exists()).toBe(false)
  })

  it('moves focus into the textarea on Edit and back to the Edit button on Save', async () => {
    const store = { dispatch: vi.fn() }
    mountEditor(NsPropRaw, { name: 'code', label: 'Code', type: 'raw' }, { id: 'n7', props: { code: { t: 'raw', src: 'x' } } }, store)
    await wrapper.findAll('button').find((b) => b.text() === 'Edit').trigger('click')
    await settle()
    expect(document.activeElement).toBe(wrapper.find('textarea').element)
    await wrapper.findAll('button').find((b) => b.text() === 'Save').trigger('click')
    await settle()
    expect(document.activeElement).toBe(wrapper.findAll('button').find((b) => b.text() === 'Edit').element)
  })

  it('Cancel drops the draft, dispatches nothing and returns focus to Edit', async () => {
    const store = { dispatch: vi.fn() }
    mountEditor(NsPropRaw, { name: 'code', label: 'Code', type: 'raw' }, { id: 'n6', props: {} }, store)
    await wrapper.findAll('button').find((b) => b.text() === 'Edit').trigger('click')
    await wrapper.find('textarea').setValue('nope')
    await wrapper.findAll('button').find((b) => b.text() === 'Cancel').trigger('click')
    await settle()
    expect(store.dispatch).not.toHaveBeenCalled()
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.findAll('button').find((b) => b.text() === 'Edit').element)
  })

  it('Save with an empty draft clears the code (allowed)', async () => {
    const store = { dispatch: vi.fn() }
    mountEditor(NsPropRaw, { name: 'code', label: 'Code', type: 'raw' }, { id: 'n9', props: { code: { t: 'raw', src: 'x' } } }, store)
    await wrapper.findAll('button').find((b) => b.text() === 'Edit').trigger('click')
    await wrapper.find('textarea').setValue('')
    const save = wrapper.findAll('button').find((b) => b.text() === 'Save')
    expect(save.attributes('disabled')).toBeUndefined()
    await save.trigger('click')
    expect(store.dispatch).toHaveBeenCalledWith('setProp', { nodeId: 'n9', prop: 'code', value: { t: 'raw', src: '' } })
  })
})

describe('inspector with the new editors', () => {
  const EDITED = ['enum', 'scale', 'trackref', 'sound', 'kit']

  it('renders every 0.1 piece with no read-only fallback left for enum, scale, trackref, sound and kit', () => {
    const { store } = realStore(createProgram)
    const phase01 = manifest.pieces.filter((p) => p.phase === '0.1')
    expect(phase01.length).toBeGreaterThan(0)
    for (const piece of phase01) {
      const node = createPiece(manifest, piece.id)
      const w = mount(NsInspector, { props: { node, store, docsBase: 'https://strudel.cc' } })
      for (const p of piece.props.filter((x) => !x.hidden && EDITED.includes(x.type))) {
        const el = w.find(`[data-prop="${p.name}"]`)
        expect(el.exists(), `${piece.id}.${p.name}`).toBe(true)
        expect(el.classes(), `${piece.id}.${p.name}`).not.toContain('ns-prop-readonly')
        expect(el.classes(), `${piece.id}.${p.name}`).toContain(`ns-prop-${p.type}`)
      }
      w.unmount()
    }
  })
})
