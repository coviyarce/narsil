import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import NsProjectDialog from '../../src/components/project/NsProjectDialog.vue'
import NsAbout from '../../src/components/project/NsAbout.vue'
import { createCommands } from '../../src/components/project/NsCommands.js'
import { parseProject, projectJson, exportCode, fileStem } from '../../src/components/project/projectFile.js'
import { renderMarkdown, creditLines } from '../../src/components/project/mdLite.js'
import { createStore, STORAGE_KEY } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import manifest from '../../src/core/manifest/index.js'
import { trance, empty } from '../../src/core/snippets/index.js'
import { print } from '../../src/core/print/index.js'
import { tracksOf } from '../../src/core/tree/index.js'

const printer = (p, mode) => print(p, manifest, mode)

function memoryStorage() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), m }
}

function setup(template = () => trance(manifest)) {
  const engine = createMockEngine()
  const storage = memoryStorage()
  const store = createStore({ engine, manifest, print: printer, storage, template })
  return { engine, storage, store }
}

const wrappers = []
function openDialog(extra = {}) {
  const s = setup()
  const download = vi.fn()
  const copy = vi.fn(async () => true)
  const wrapper = mount(NsProjectDialog, { props: { store: s.store, manifest, modelValue: true, storage: s.storage, download, copy, ...extra }, attachTo: document.body })
  wrappers.push(wrapper)
  return { ...s, wrapper, download, copy }
}
afterEach(() => {
  while (wrappers.length) wrappers.pop().unmount()
})

const text = () => document.body.textContent.replace(/\s+/g, ' ')
const button = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === t)

describe('Project dialog: export', () => {
  it('Export .strudel downloads the printed export text', async () => {
    const { store, download } = openDialog()
    button('Export .strudel').click()
    await flushPromises()
    const expected = print(store.program.value, manifest, 'export').code
    expect(download).toHaveBeenCalledTimes(1)
    const [name, body] = download.mock.calls[0]
    expect(name).toBe('trance-sketch.strudel')
    expect(body).toBe(expected)
    expect(body).toContain('// voice:') // export mode carries the voice comment
    expect(text()).toContain('Downloaded trance-sketch.strudel.')
  })

  it('Copy code copies the same text and says so, or says why not', async () => {
    const { store, copy } = openDialog()
    button('Copy code').click()
    await flushPromises()
    expect(copy).toHaveBeenCalledWith(exportCode(store.program.value, manifest))
    expect(text()).toContain('Copied the code.')
    copy.mockResolvedValueOnce(false)
    button('Copy code').click()
    await flushPromises()
    expect(text()).toContain('did not allow copying')
  })

  it('Download project JSON gives a file that loads back to the same program', async () => {
    const { store, download } = openDialog()
    button('Download project JSON').click()
    await flushPromises()
    const [name, body] = download.mock.calls[0]
    expect(name).toBe('trance-sketch.json')
    const back = parseProject(body, manifest)
    expect(back.program).toEqual(JSON.parse(JSON.stringify(store.program.value)))
    expect(body).toBe(projectJson(store.program.value))
  })
})

describe('Project dialog: new project', () => {
  it('asks first, and Keep leaves the project alone', async () => {
    const { store } = openDialog()
    const before = store.program.value
    button('New from Empty').click()
    await flushPromises()
    expect(text()).toContain('Replace the current project?')
    button('Keep this project').click()
    await flushPromises()
    expect(store.program.value).toBe(before)
  })

  it('Replace builds the template, resets history and keeps it saved', async () => {
    const { store, storage, wrapper } = openDialog()
    expect(tracksOf(store.program.value).length).toBeGreaterThan(0)
    button('New from Empty').click()
    await flushPromises()
    button('Replace project').click()
    await flushPromises()
    expect(tracksOf(store.program.value).length).toBe(0)
    expect(store.program.value.meta.name).toBe('Untitled')
    expect(store.state.canUndo).toBe(false)
    expect(JSON.parse(storage.m.get(STORAGE_KEY)).meta.name).toBe('Untitled')
    expect(wrapper.emitted('loaded')?.[0]).toEqual([{ name: 'Untitled' }])
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
  })
})

describe('Project dialog: load', () => {
  it('rejects text that is not JSON, with a reason, and changes nothing', async () => {
    const { store, wrapper } = openDialog()
    const before = store.program.value
    wrapper.vm.loadText('{ nope')
    await flushPromises()
    expect(document.body.querySelector('[data-problem]').textContent).toContain('not valid JSON')
    expect(store.program.value).toBe(before)
  })

  it('rejects JSON that is not a project, and a project that breaks the rules', async () => {
    const { store, wrapper } = openDialog()
    const before = store.program.value
    wrapper.vm.loadText('{"hello": 1}')
    await flushPromises()
    expect(document.body.querySelector('[data-problem]').textContent).toContain('not a Narsil project')
    const broken = JSON.parse(JSON.stringify(store.program.value))
    broken.meta.nextId = 1
    wrapper.vm.loadText(JSON.stringify(broken))
    await flushPromises()
    expect(document.body.querySelector('[data-problem]').textContent).toContain('nextId')
    expect(store.program.value).toBe(before)
  })

  it('loads a sound project file chosen through the file input', async () => {
    const { store, wrapper } = openDialog()
    const other = empty(manifest)
    const file = new File([JSON.stringify({ ...other, meta: { ...other.meta, name: 'From file' } })], 'x.json', { type: 'application/json' })
    const input = document.body.querySelector('input[type=file]')
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() => expect(store.program.value.meta.name).toBe('From file'))
    expect(wrapper.emitted('loaded')?.[0]).toEqual([{ name: 'From file' }])
    expect(document.body.querySelector('[data-problem]')).toBeNull()
  })
})

describe('projectFile helpers', () => {
  it('names files from the project name', () => {
    expect(fileStem({ meta: { name: 'My  Big Tune!' } })).toBe('my-big-tune')
    expect(fileStem({ meta: { name: '' } })).toBe('narsil-project')
  })
})

describe('About', () => {
  const open = (props = {}) => {
    const w = mount(NsAbout, { props: { modelValue: true, ...props }, attachTo: document.body })
    wrappers.push(w)
    return w
  }

  it('credits Salamander Grand Piano by Alexander Holm under CC BY 3.0', () => {
    open()
    const credits = document.body.querySelector('[data-credits]').textContent
    expect(credits).toContain('Salamander Grand Piano V3 by Alexander Holm')
    expect(credits).toContain('CC BY 3.0')
  })

  it('credits Covi-pi-1 (CC BY 4.0) and carries the Strudel AGPL notice and the source policy', () => {
    open()
    expect(text()).toContain('Covi-pi-1 Design')
    expect(text()).toContain('CC BY 4.0')
    expect(document.body.querySelector('[data-agpl]').textContent).toContain('AGPL-3.0-or-later')
    expect(document.body.querySelector('[data-source-policy]').textContent).toContain('available on request')
  })

  it('renders the licence file content, and shows the build when given', () => {
    open({ version: '0.1.0', commit: 'abc1234' })
    const html = document.body.querySelector('[data-licences]').innerHTML
    expect(html).toContain('uzu-drumkit')
    expect(html).toContain('Unlicense')
    expect(document.body.querySelector('[data-build]').textContent).toContain('abc1234')
  })

  it('never lets markup in a licence text through', () => {
    open({ licences: '## Pack\n\n<script>alert(1)</script> and [x](javascript:alert(1))' })
    const box = document.body.querySelector('[data-licences]')
    expect(box.querySelector('script')).toBeNull()
    expect(box.querySelector('a[href^="javascript"]')).toBeNull()
  })
})

describe('mdLite', () => {
  it('renders headings, lists, tables and links', () => {
    const html = renderMarkdown('## A\n\n- one\n  more\n- two\n\n| x | y |\n| - | - |\n| 1 | <https://a.b/c> |\n')
    expect(html).toContain('<h4>A</h4>')
    expect(html).toContain('<li>one more</li>')
    expect(html).toContain('<th scope="col">x</th>')
    expect(html).toContain('<a href="https://a.b/c"')
  })
  it('finds credit lines that wrap across lines', () => {
    expect(creditLines('- Credit line for About: "A by B,\n  CC BY 3.0 (https://x.y)".\n- **Credit required:** "garden by mot4i"')).toEqual(['A by B, CC BY 3.0 (https://x.y)', 'garden by mot4i'])
  })
})

describe('Commands', () => {
  function build() {
    const s = setup()
    const actions = { openPalette: vi.fn(), openProject: vi.fn(), openAbout: vi.fn(), openVoice: vi.fn() }
    return { ...s, actions, commands: createCommands({ store: s.store, manifest, actions }) }
  }
  const ids = (groups) => groups.flatMap((g) => g.items.map((i) => i.id))

  it('lists Play, Undo, Redo, Add pieces, Export, About and Voice, each with a label', () => {
    const { commands } = build()
    const groups = commands.groups()
    const all = ids(groups)
    for (const id of ['play-stop', 'undo', 'redo', 'export', 'about', 'voice', 'add:filter']) expect(all).toContain(id)
    expect(groups.flatMap((g) => g.items).every((i) => i.label && i.id)).toBe(true)
    expect(new Set(all).size).toBe(all.length)
  })

  it('Play/Stop follows the transport', async () => {
    const { commands, store, engine } = build()
    expect(commands.groups()[0].items[0].label).toBe('Play')
    commands.run('play-stop')
    await vi.waitFor(() => expect(store.state.playing).toBe(true))
    expect(engine.calls.play.length).toBe(1)
    expect(commands.groups()[0].items[0].label).toBe('Stop')
    commands.run('play-stop')
    expect(store.state.playing).toBe(false)
  })

  it('Undo and Redo go through the store and refuse in words when there is nothing to do', () => {
    const { commands, store } = build()
    expect(commands.run('undo')).toEqual({ ok: false, message: 'Nothing to undo.' })
    const t = tracksOf(store.program.value)[0]
    store.setTrackState(t.id, 'mute')
    expect(commands.run('undo')).toEqual({ ok: true })
    expect(store.program.value.children.flatMap((c) => c).length).toBeGreaterThan(0)
    expect(commands.run('redo')).toEqual({ ok: true })
  })

  it('Add, Export, About and Voice hand over to the shell', () => {
    const { commands, actions } = build()
    commands.run('add:filter')
    expect(actions.openPalette).toHaveBeenCalledWith('filter')
    commands.run('export')
    expect(actions.openProject).toHaveBeenCalledWith('export')
    commands.run('about')
    commands.run('voice')
    expect(actions.openAbout).toHaveBeenCalled()
    expect(actions.openVoice).toHaveBeenCalled()
    expect(commands.run('add:nothing').ok).toBe(false)
    expect(commands.run('what').ok).toBe(false)
  })
})
