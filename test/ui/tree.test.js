import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import NsTree from '../../src/components/tree/NsTree.vue'
import { createStore } from '../../src/app/store/index.js'
import { createMockEngine } from '../../src/engine/mock.js'
import manifest from '../../src/core/manifest/index.js'
import { addPiece, createProgram, tracksOf } from '../../src/core/tree/index.js'

/** Kick (Drum), then Acid (Notes with a Filter and an Echo). The real manifest, the real tree, the real store. */
function template() {
  let p = createProgram()
  const add = (req) => {
    const r = addPiece(p, manifest, req)
    expect(r.refused, JSON.stringify(req)).toBeUndefined()
    p = r.program
  }
  add({ pieceId: 'drum', displayName: 'Kick' })
  add({ pieceId: 'notes', displayName: 'Acid' })
  const acid = tracksOf(p)[1].id
  add({ pieceId: 'filter', trackId: acid })
  add({ pieceId: 'echo', trackId: acid })
  return p
}

let wrapper, store
const print = () => ({ code: '', spans: [] })
const flush = async () => {
  await nextTick()
  await nextTick()
}

/** The app owns Ctrl/Cmd+Z; this stands in for it. */
const appUndo = (e) => {
  const k = e.key.toLowerCase()
  if ((e.ctrlKey || e.metaKey) && k === 'z') (e.shiftKey ? store.redo() : store.undo())
}

function setup(tpl = template) {
  store = createStore({ engine: createMockEngine(), manifest, print, storage: null, template: tpl })
  wrapper = mount(NsTree, { props: { store }, attachTo: document.body })
  document.addEventListener('keydown', appUndo)
  return store
}
afterEach(() => {
  document.removeEventListener('keydown', appUndo)
  wrapper?.unmount()
  store?.dispose()
  document.body.innerHTML = ''
})

const rowOf = (id) => wrapper.find(`[data-row="${id}"]`)
const rowNamed = (name, kind) => wrapper.findAll('[role="treeitem"]').find((r) => r.find('.ns-tree__name').text() === name && (!kind || r.attributes('data-kind') === kind))
const names = () => wrapper.findAll('[role="treeitem"]').map((r) => r.find('.ns-tree__name').text())
const status = () => wrapper.find('[role="status"]').text().replace(/​/g, '')
const trackNamed = (name) => tracksOf(store.program.value).find((t) => (store.program.value.meta.displayNames[t.id] ?? t.label) === name)
const linkNames = (name) => trackNamed(name).chain.links.map((l) => manifest.byId(l.piece).label)

/** A key on whatever has the focus, like the keyboard does. */
async function press(key, opts = {}) {
  const el = document.activeElement
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts }))
  await flush()
}
async function focusRow(row) {
  row.element.focus()
  await flush()
}
const typeText = async (text) => {
  for (const c of text) await press(c)
}

describe('NsTree roles and aria', () => {
  beforeEach(() => setup())

  it('is a tree of tree items with levels, sizes and one focus stop', () => {
    const tree = wrapper.find('[role="tree"]')
    expect(tree.exists()).toBe(true)
    expect(tree.attributes('aria-label')).toBe('Project tree')
    const items = wrapper.findAll('[role="treeitem"]')
    expect(items.length).toBeGreaterThan(8)
    expect(items.filter((i) => i.attributes('tabindex') === '0')).toHaveLength(1)
    expect(wrapper.find('.cp-context-menu__area').attributes('tabindex')).toBe('-1')
    for (const i of items) {
      expect(Number(i.attributes('aria-level'))).toBeGreaterThanOrEqual(1)
      expect(['true', 'false']).toContain(i.attributes('aria-selected'))
    }
  })

  it('puts the program at level 1, tracks at 2 and their pieces at 3', () => {
    expect(rowNamed('Untitled').attributes('aria-level')).toBe('1')
    expect(rowNamed('Acid').attributes('aria-level')).toBe('2')
    expect(rowNamed('Filter').attributes('aria-level')).toBe('3')
    expect(rowNamed('Acid').attributes('aria-setsize')).toBe('4') // Tempo, Kick, Acid, Voice
    expect(rowNamed('Acid').attributes('aria-posinset')).toBe('3')
  })

  it('opens and closes only rows that have children (aria-expanded)', () => {
    expect(rowNamed('Acid').attributes('aria-expanded')).toBe('true')
    expect(rowNamed('Filter').attributes('aria-expanded')).toBeUndefined()
    expect(rowNamed('Voice').attributes('aria-expanded')).toBeUndefined()
  })

  it('marks the selected row with aria-selected and calls store.select', async () => {
    await rowNamed('Filter').trigger('click')
    expect(rowNamed('Filter').attributes('aria-selected')).toBe('true')
    expect(rowNamed('Echo').attributes('aria-selected')).toBe('false')
    expect(store.state.selection.nodeId).toBe(rowNamed('Filter').attributes('data-row'))
  })

  it('shows rows as text only: no buttons inside the tree', () => {
    expect(wrapper.find('[role="tree"]').findAll('button, a, input, [role="button"]')).toHaveLength(0)
  })

  it('shows the state word on a track and a one-line summary on a piece', async () => {
    expect(rowNamed('Acid').find('.ns-tree__state').text()).toBe('Playing')
    expect(rowNamed('Filter').find('.ns-tree__summary').text()).toBe('cutoff 800 Hz · resonance 1')
    store.setTrackState(trackNamed('Kick').id, 'mute')
    store.setTrackState(trackNamed('Acid').id, 'solo')
    await flush()
    expect(rowNamed('Kick').find('.ns-tree__state').text()).toBe('Muted')
    expect(rowNamed('Acid').find('.ns-tree__state').text()).toBe('Solo')
  })

  it('lists Tempo, the tracks in order, the pieces in chain order and the Voice last', () => {
    expect(names()).toEqual(['Untitled', 'Tempo', 'Kick', 'Drum', 'Mixer', 'Acid', 'Notes', 'Filter', 'Echo', 'Mixer', 'Voice'])
  })
})

describe('NsTree keyboard', () => {
  beforeEach(() => setup())

  it('moves with Up, Down, Home and End, and Enter selects', async () => {
    const first = wrapper.find('[role="treeitem"][tabindex="0"]')
    await focusRow(first)
    await press('ArrowDown')
    expect(document.activeElement.querySelector('.ns-tree__name').textContent).toBe('Tempo')
    await press('End')
    expect(document.activeElement.querySelector('.ns-tree__name').textContent).toBe('Voice')
    await press('Home')
    expect(document.activeElement.querySelector('.ns-tree__name').textContent).toBe('Untitled')
    await press('ArrowDown')
    await press('ArrowDown')
    await press('Enter')
    expect(store.state.selection.nodeId).toBe(trackNamed('Kick').id)
    expect(wrapper.findAll('[tabindex="0"][role="treeitem"]')).toHaveLength(1)
  })

  it('closes with Left, opens with Right, and Left on a leaf goes to its parent', async () => {
    await focusRow(rowNamed('Acid'))
    await press('ArrowLeft')
    expect(rowNamed('Acid').attributes('aria-expanded')).toBe('false')
    expect(names()).not.toContain('Filter')
    await press('ArrowRight')
    expect(rowNamed('Acid').attributes('aria-expanded')).toBe('true')
    await press('ArrowRight') // already open: into the first child
    expect(document.activeElement.querySelector('.ns-tree__name').textContent).toBe('Notes')
    await press('ArrowLeft') // a leaf: back to the parent
    expect(document.activeElement.querySelector('.ns-tree__name').textContent).toBe('Acid')
  })

  it('jumps by type-ahead and cycles on a repeated letter', async () => {
    await focusRow(wrapper.find('[role="treeitem"][tabindex="0"]'))
    await press('e')
    expect(document.activeElement.querySelector('.ns-tree__name').textContent).toBe('Echo')
    await new Promise((r) => setTimeout(r, 750))
    await press('v')
    expect(document.activeElement.querySelector('.ns-tree__name').textContent).toBe('Voice')
    await new Promise((r) => setTimeout(r, 750))
    await press('m') // two Mixers: the same letter later moves to the next one
    const first = document.activeElement.dataset.row
    await new Promise((r) => setTimeout(r, 750))
    await press('m')
    expect(document.activeElement.dataset.row).not.toBe(first)
    await new Promise((r) => setTimeout(r, 750))
    await typeText('fi')
    expect(document.activeElement.querySelector('.ns-tree__name').textContent).toBe('Filter')
  })

  it('builds a track from the keyboard only: select, move, delete, undo', async () => {
    await focusRow(rowNamed('Echo'))
    await press('Enter')
    expect(store.state.selection.nodeId).toBe(rowNamed('Echo').attributes('data-row'))

    await press('ArrowUp', { altKey: true })
    expect(status()).toBe('Echo moved above Filter')
    expect(linkNames('Acid')).toEqual(['Echo', 'Filter', 'Mixer'])
    expect(document.activeElement.dataset.row).toBe(rowNamed('Echo').attributes('data-row')) // focus stays on the moved row

    await press('ArrowDown', { altKey: true })
    expect(status()).toBe('Echo moved below Filter')
    expect(linkNames('Acid')).toEqual(['Filter', 'Echo', 'Mixer'])

    await focusRow(rowNamed('Filter'))
    await press('Delete')
    expect(status()).toBe('Filter deleted')
    expect(linkNames('Acid')).toEqual(['Echo', 'Mixer'])
    // focus and selection land on the row that took its place
    expect(document.activeElement.querySelector('.ns-tree__name').textContent).toBe('Echo')
    expect(store.state.selection.nodeId).toBe(document.activeElement.dataset.row)

    await press('z', { ctrlKey: true })
    expect(status()).toBe('Undone: Filter is back')
    expect(document.activeElement.getAttribute('role')).toBe('treeitem')
    expect(linkNames('Acid')).toEqual(['Filter', 'Echo', 'Mixer'])
    expect(names()).toContain('Filter')

    await press('z', { ctrlKey: true, shiftKey: true })
    expect(status()).toBe('Redone: Filter removed')
    expect(linkNames('Acid')).toEqual(['Echo', 'Mixer'])
    expect(document.activeElement.getAttribute('role')).toBe('treeitem')
  })

  it('runs Alt+Up on the focused row even when another row was selected', async () => {
    store.select(trackNamed('Kick').id)
    await focusRow(rowNamed('Echo'))
    await press('ArrowUp', { altKey: true })
    expect(linkNames('Acid')).toEqual(['Echo', 'Filter', 'Mixer'])
    expect(store.state.selection.nodeId).toBe(rowNamed('Echo').attributes('data-row'))
  })
})

describe('NsTree refusals and disabled actions', () => {
  beforeEach(() => setup())

  it('says why a move cannot happen', async () => {
    await focusRow(rowNamed('Filter'))
    await press('ArrowUp', { altKey: true })
    expect(status()).toBe('Filter cannot go above Notes: pieces keep a fixed order by kind.')
    await focusRow(rowNamed('Echo'))
    await press('ArrowDown', { altKey: true })
    expect(status()).toBe('Echo cannot go below Mixer: the Mixer always stays last.')
    expect(linkNames('Acid')).toEqual(['Filter', 'Echo', 'Mixer'])
  })

  it('surfaces the plain reason a tree command refuses', async () => {
    await rowNamed('Acid').trigger('click')
    const wrap = wrapper.find('[data-action="wrap"]')
    await wrap.trigger('click')
    expect(status()).toBe('Acid wrapped in Layer')
    expect(rowNamed('Layer 1').exists()).toBe(true)
    await wrap.trigger('click')
    expect(status()).toBe('This track is already layered.')
  })

  it('disables Delete on a Mixer with the reason, by the key and by the keyboard', async () => {
    const mixer = wrapper.findAll('[data-kind="piece"]').find((r) => r.find('.ns-tree__name').text() === 'Mixer')
    await mixer.trigger('click')
    const del = wrapper.find('[data-action="delete"]')
    expect(del.attributes('aria-disabled')).toBe('true')
    const why = del.attributes('aria-describedby')
    expect(wrapper.find(`#${why}`).text()).toBe('A track always has a Mixer, so it cannot be removed.')
    await focusRow(mixer)
    await press('Delete')
    expect(status()).toBe('A track always has a Mixer, so it cannot be removed.')
    expect(store.program.value.children.length).toBe(3)
    await del.trigger('click')
    expect(status()).toBe('A track always has a Mixer, so it cannot be removed.')
  })

  it('has no structural actions on Voice, Tempo and the program', async () => {
    for (const name of ['Voice', 'Tempo', 'Untitled']) {
      await rowNamed(name).trigger('click')
      for (const a of ['up', 'down', 'duplicate', 'wrap', 'delete']) {
        expect(wrapper.find(`[data-action="${a}"]`).attributes('aria-disabled'), `${name} ${a}`).toBe('true')
      }
    }
    await rowNamed('Voice').trigger('click')
    expect(wrapper.find('[data-action="add"]').attributes('aria-disabled')).toBe('true')
  })

  it('keeps the disabled reason in view for the keyboard', async () => {
    await rowNamed('Voice').trigger('click')
    wrapper.find('[data-action="delete"]').element.focus()
    await wrapper.find('[data-action="delete"]').trigger('focusin')
    expect(wrapper.find('.ns-tree__reason').text()).toBe('The Voice is always there.')
  })
})

describe('NsTree actions', () => {
  beforeEach(() => setup())

  it('asks before deleting a track, and deletes it on yes', async () => {
    await focusRow(rowNamed('Kick'))
    await press('Delete')
    const dialog = wrapper.find('dialog[role="alertdialog"]')
    expect(dialog.exists()).toBe(true)
    expect(dialog.text()).toContain('Delete Kick?')
    expect(trackNamed('Kick')).toBeDefined()
    const yes = dialog.findAll('button').find((b) => b.text() === 'Delete')
    await yes.trigger('click')
    await flush()
    expect(trackNamed('Kick')).toBeUndefined()
    expect(status()).toBe('Kick deleted')
    expect(document.activeElement.getAttribute('role')).toBe('treeitem')
    expect(store.state.selection.nodeId).toBe(document.activeElement.dataset.row)
  })

  it('keeps the track when the question is answered with Cancel', async () => {
    await focusRow(rowNamed('Kick'))
    await press('Delete')
    const no = wrapper.find('dialog').findAll('button').find((b) => b.text() === 'Cancel')
    await no.trigger('click')
    await flush()
    expect(trackNamed('Kick')).toBeDefined()
    expect(status()).toBe('Delete cancelled.')
  })

  it('asks too when the head of a track is deleted, since the whole track goes', async () => {
    await focusRow(rowNamed('Drum'))
    await press('Delete')
    expect(wrapper.find('dialog').text()).toContain('Delete this track?')
  })

  it('duplicates a track and moves to the copy', async () => {
    await rowNamed('Acid').trigger('click')
    const key = wrapper.find('[data-action="duplicate"]')
    key.element.focus()
    await key.trigger('click')
    await flush()
    expect(status()).toBe('Acid duplicated')
    expect(tracksOf(store.program.value)).toHaveLength(3)
    expect(rowNamed('Acid copy').attributes('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(key.element) // from the toolbar the focus stays
  })

  it('moves with the toolbar keys too, and the focus stays on the key', async () => {
    await rowNamed('Echo').trigger('click')
    const up = wrapper.find('[data-action="up"]')
    up.element.focus()
    await up.trigger('click')
    await flush()
    expect(status()).toBe('Echo moved above Filter')
    expect(linkNames('Acid')).toEqual(['Echo', 'Filter', 'Mixer'])
    expect(document.activeElement).toBe(up.element)
  })

  it('adds with Plus as well as Insert', async () => {
    await focusRow(rowNamed('Acid'))
    await press('+')
    expect(wrapper.emitted('add').at(-1)[0].trackId).toBe(trackNamed('Acid').id)
    await press('Insert')
    expect(wrapper.emitted('add')).toHaveLength(2)
  })

  it('gives each row a hidden comma between its name, state and summary', () => {
    const seps = rowNamed('Acid').findAll('.cp-sr-only').map((e) => e.text())
    expect(seps).toEqual([',', ','])
    expect(wrapper.find('.ns-sr-only').exists()).toBe(false)
  })

  it('asks the host for the Palette with the place to add to', async () => {
    await rowNamed('Acid').trigger('click')
    await wrapper.find('[data-action="add"]').trigger('click')
    const [event] = wrapper.emitted('add').at(-1)
    expect(event.trackId).toBe(trackNamed('Acid').id)
    expect(event.kind).toBe('track')
    expect(status()).toBe('Choose a piece to add to Acid.')
    // nothing selected: a new track
    store.select(null)
    await flush()
    await wrapper.find('[data-action="add"]').trigger('click')
    expect(wrapper.emitted('add').at(-1)[0].kind).toBe('program')
  })

  it('offers the same actions in the context menu, on the row that was clicked', async () => {
    await rowNamed('Echo').trigger('contextmenu', { clientX: 40, clientY: 40 })
    await flush()
    expect(store.state.selection.nodeId).toBe(rowNamed('Echo').attributes('data-row'))
    const menu = wrapper.find('[role="menu"]')
    expect(menu.exists()).toBe(true)
    const items = menu.findAll('[role="menuitem"]').map((i) => i.find('.cp-context-menu__label').text())
    expect(items).toEqual(['Add', 'Move up', 'Move down', 'Duplicate', 'Wrap in Layer', 'Delete'])
    expect(wrapper.find('.cp-context-menu__shortcut').text()).toBe('Insert')
    const disabled = menu.findAll('[role="menuitem"][aria-disabled="true"]').map((i) => i.find('.cp-context-menu__label').text())
    expect(disabled).toEqual(['Move down', 'Duplicate', 'Wrap in Layer'])
    await menu.findAll('[role="menuitem"]')[1].trigger('click')
    await flush()
    await flush()
    expect(linkNames('Acid')).toEqual(['Echo', 'Filter', 'Mixer'])
    expect(document.activeElement.dataset.row).toBe(rowNamed('Echo').attributes('data-row'))
  })

  it('returns the focus to the row, not the nameless area, when the menu closes with Escape', async () => {
    await rowNamed('Echo').trigger('contextmenu', { clientX: 40, clientY: 40 })
    await flush()
    const item = wrapper.find('[role="menuitem"]')
    item.element.focus()
    await item.trigger('keydown', { key: 'Escape' })
    await flush()
    await flush()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement.getAttribute('role')).toBe('treeitem')
    expect(document.activeElement.dataset.row).toBe(rowNamed('Echo').attributes('data-row'))
  })

  it('starts a track delete from the menu, asks, and lands on a row after yes', async () => {
    await rowNamed('Kick').trigger('contextmenu', { clientX: 40, clientY: 40 })
    await flush()
    const del = wrapper.findAll('[role="menuitem"]').find((i) => i.text().startsWith('Delete'))
    await del.trigger('click')
    await flush()
    await flush()
    const dialog = wrapper.find('dialog[role="alertdialog"]')
    expect(dialog.text()).toContain('Delete Kick?')
    expect(trackNamed('Kick')).toBeDefined()
    await dialog.findAll('button').find((b) => b.text() === 'Delete').trigger('click')
    await flush()
    await flush()
    expect(trackNamed('Kick')).toBeUndefined()
    expect(document.activeElement.getAttribute('role')).toBe('treeitem')
    expect(store.state.selection.nodeId).toBe(document.activeElement.dataset.row)
  })

  it('moves the focus to the folded row when a click folds the row above the focused child', async () => {
    await focusRow(rowNamed('Filter'))
    await rowNamed('Acid').find('.ns-tree__twisty').trigger('click')
    await flush()
    expect(rowNamed('Acid').attributes('aria-expanded')).toBe('false')
    expect(document.activeElement.dataset.row).toBe(rowNamed('Acid').attributes('data-row'))
    expect(wrapper.findAll('[tabindex="0"][role="treeitem"]')).toHaveLength(1)
  })

  it('selects the nearest surviving ancestor when the selected node disappears', async () => {
    const echo = rowNamed('Echo').attributes('data-row')
    store.select(echo)
    store.dispatch('removePiece', { nodeId: echo })
    await flush()
    await flush()
    expect(store.state.selection.nodeId).toBe(trackNamed('Acid').id)
  })

  it('opens the folds above a row that is selected from outside', async () => {
    await focusRow(rowNamed('Acid'))
    await press('ArrowLeft')
    const echo = store.program.value.children[2].chain.links[1]
    store.select(echo.id)
    await flush()
    expect(rowNamed('Acid').attributes('aria-expanded')).toBe('true')
    expect(rowNamed('Echo').attributes('aria-selected')).toBe('true')
  })
})

describe('NsTree nested rows', () => {
  it('shows layers and pattern pieces below the piece that holds them', async () => {
    setup(() => {
      let p = template()
      const acid = tracksOf(p)[1]
      let r = addPiece(p, manifest, { pieceId: 'add', patternOf: { nodeId: acid.chain.head.id, prop: 'notes' } })
      expect(r.refused).toBeUndefined()
      p = r.program
      r = addPiece(p, manifest, { pieceId: 'reverse', patternOf: { nodeId: acid.chain.head.id, prop: 'notes' } })
      if (!r.refused) p = r.program
      return p
    })
    const notes = rowNamed('Notes')
    expect(notes.attributes('aria-expanded')).toBe('true')
    const add = rowNamed('Add')
    expect(add.exists()).toBe(true)
    expect(add.attributes('aria-level')).toBe('4')
    expect(add.attributes('tabindex')).toBeDefined()
    // moving inside the nested pattern chain works the same way
    await focusRow(add)
    await press('Enter')
    expect(wrapper.find('[data-action="add"]').attributes('aria-disabled')).toBeUndefined()
  })

  it('shows the layers of a wrapped track as Layer rows', async () => {
    setup()
    await rowNamed('Acid').trigger('click')
    await wrapper.find('[data-action="wrap"]').trigger('click')
    const layer = rowNamed('Layer 1')
    expect(layer.attributes('aria-level')).toBe('4')
    expect(layer.attributes('aria-expanded')).toBe('true')
    expect(rowNamed('Layer', 'piece').attributes('aria-level')).toBe('3')
    expect(rowNamed('Notes').attributes('aria-level')).toBe('5')
    await layer.trigger('click')
    expect(wrapper.find('[data-action="delete"]').attributes('aria-disabled')).toBe('true')
    expect(wrapper.find('[data-action="add"]').attributes('aria-disabled')).toBeUndefined()
    await wrapper.find('[data-action="add"]').trigger('click')
    expect(wrapper.emitted('add').at(-1)[0].chainId).toBe(layer.attributes('data-row'))
  })
})
