<script setup>
// NsTree, the navigator (PLAN 4.1): the WAI-ARIA tree pattern with one focus stop, arrow keys and type-ahead.
// A row is text only (icon, name, one-line summary). The actions for the selected row sit in a toolbar above the
// tree, in a context menu and on the keyboard (Alt+Up and Alt+Down move, Delete removes, Ctrl+Z undoes); every
// result and every refusal is said in a polite status line. Built for Covi-pi-1 later (PLAN 4.7): only --cp-*
// tokens, cp- class conventions with an ns- prefix, no scoped styles.
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, unref, useId, watch } from 'vue'
import { CpAlertDialog, CpContextMenu, CpKey, CpToolbar } from '@coviyarce/covi-pi-1-design'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, Layers, Plus, Trash2 } from 'lucide-vue-next'
import manifestDefault from '../../core/manifest/index.js'
import { ACTIONS, buildRows, describeChange, planActions } from './rows.js'

const props = defineProps({
  /** The store (createStore): program (a ref), state.selection, select, dispatch, undo, redo and optionally manifest. */
  store: { type: Object, required: true },
  /** Defaults to store.manifest, then the app manifest. */
  manifest: { type: Object, default: undefined },
  /** The accessible name of the tree. */
  label: { type: String, default: 'Project tree' }
})
/** add: the Add action was asked for; the host opens the Palette for { rowId, kind, trackId, chainId, patternOf }. */
const emit = defineEmits(['add'])

const uid = useId()
const mf = computed(() => props.manifest ?? props.store.manifest ?? manifestDefault)
const program = computed(() => unref(props.store.program))
const model = computed(() => buildRows(program.value, mf.value))
const selectedId = computed(() => props.store.state?.selection?.nodeId ?? null)

// ---------------------------------------------------------------- what is visible

/** Ids of rows the user has folded. Everything starts open. */
const folded = ref(new Set())
const visible = computed(() => {
  const out = []
  const hidden = new Set()
  for (const r of model.value.rows) {
    if (r.parentId && (hidden.has(r.parentId) || folded.value.has(r.parentId))) {
      hidden.add(r.id)
      continue
    }
    out.push(r)
  }
  return out
})
const focusId = ref(null)
let focusIndex = 0
/** The one row in the tab order: the focused row, else the selected one, else the place the focus was. */
const activeId = computed(() => {
  const v = visible.value
  if (focusId.value && v.some((r) => r.id === focusId.value)) return focusId.value
  if (selectedId.value && v.some((r) => r.id === selectedId.value)) return selectedId.value
  return v[Math.min(focusIndex, v.length - 1)]?.id ?? null
})

const root = ref(null)
const rowEl = (id) => root.value?.querySelector(`[data-row="${id}"]`)
async function focusRow(id) {
  focusId.value = id
  await nextTick()
  rowEl(id)?.focus()
}

// A row selected from elsewhere (a Rack tile, the OLED) opens the folds above it.
watch(selectedId, (id) => {
  const row = id && model.value.byId.get(id)
  if (!row) return
  let p = row.parentId
  const next = new Set(folded.value)
  while (p) {
    next.delete(p)
    p = model.value.byId.get(p)?.parentId ?? null
  }
  folded.value = next
})

// ---------------------------------------------------------------- the status line

const status = ref('')
let flip = false
/** Polite status. A zero-width mark makes the same words announce again. */
function say(text) {
  flip = !flip
  status.value = text + (flip ? '' : '​')
}

// ---------------------------------------------------------------- actions

const ICONS = { add: Plus, up: ArrowUp, down: ArrowDown, duplicate: Copy, wrap: Layers, delete: Trash2 }
const LABELS = { add: 'Add', up: 'Move up', down: 'Move down', duplicate: 'Duplicate', wrap: 'Wrap in', delete: 'Delete' }
const SHORTCUTS = { add: 'Insert', up: 'Alt+Up', down: 'Alt+Down', delete: 'Delete' }

/** The row the toolbar acts on: the selected one, else the program (so Add makes a new track). */
const target = computed(() => model.value.byId.get(selectedId.value) ?? model.value.rows[0])
const plans = computed(() => planActions(target.value, mf.value))
const stackLabel = computed(() => (mf.value.byMethod?.('stack')?.piece ?? mf.value.byId('layer'))?.label ?? 'Layer')
const keyLabel = (a) => (a === 'wrap' ? `Wrap in` : LABELS[a])
const keyAria = (a) => (a === 'wrap' ? `Wrap in ${stackLabel.value}` : LABELS[a])

const menuItems = computed(() => {
  const items = ACTIONS.map((a) => ({
    label: a === 'wrap' ? `Wrap in ${stackLabel.value}` : LABELS[a], value: a, shortcut: SHORTCUTS[a], danger: a === 'delete', disabled: !plans.value[a].enabled
  }))
  items.splice(5, 0, { separator: true })
  return items
})

/** Rows to land on after a delete: the one that takes its place, then the one before, then the parent. */
function neighbours(row) {
  const v = visible.value
  const i = v.findIndex((r) => r.id === row.id)
  let after = i + 1
  while (after < v.length && v[after].level > row.level) after++
  return [v[after]?.id, v[i - 1]?.id, row.parentId].filter(Boolean)
}

const pending = ref(null) // the delete waiting for a yes
const confirmOpen = ref(false)

/** Run one action on a row. Disabled and refused actions say why in the status line. */
/** @param {'toolbar' | 'menu' | 'tree'} from where it came from; a toolbar key keeps the focus (except Delete) */
function run(action, row = target.value, from = 'tree') {
  const plan = planActions(row, mf.value)[action]
  if (!plan.enabled) return say(plan.reason)
  if (action === 'add') {
    emit('add', plan.event)
    return say(plan.say)
  }
  if (plan.confirm) {
    pending.value = { plan, row, from }
    confirmOpen.value = true
    return
  }
  execute(plan, row, action, from)
}

function execute(plan, row, action, from = 'tree') {
  const landing = action === 'delete' ? neighbours(row) : []
  const before = new Set(program.value.children.map((c) => c.id))
  const result = props.store.dispatch(plan.command, plan.args)
  if (result.refused) return say(result.refused)
  if (result.noop) return say('Nothing changed.')
  skipAnnounce = true // this action says what it did itself
  say(plan.say)
  if (action === 'delete') {
    const next = landing.find((id) => model.value.byId.has(id))
    if (next) {
      props.store.select(next)
      focusRow(next)
    }
  } else if (action === 'duplicate') {
    const copy = program.value.children.find((c) => c.type === 'track' && !before.has(c.id))
    if (copy) {
      props.store.select(copy.id)
      if (from !== 'toolbar') focusRow(copy.id)
    }
  } else if (from !== 'toolbar') focusRow(row.id)
}

function onConfirm() {
  const p = pending.value
  pending.value = null
  if (p) execute(p.plan, p.row, 'delete', p.from)
}
function onCancelConfirm() {
  const p = pending.value
  pending.value = null
  say('Delete cancelled.')
  if (p) focusRow(p.row.id)
}

/** Ctrl/Cmd+Z and Shift+Z reach the app; the tree only notes which one it was, to say what changed. */
let lastHistory = ''
function noteHistory(e) {
  const k = e.key.toLowerCase()
  lastHistory = k === 'y' || e.shiftKey ? 'Redone' : 'Undone'
}

let skipAnnounce = false
let lastSelected = null
watch(selectedId, (id) => id && (lastSelected = id), { flush: 'sync', immediate: true })

/** When the program changes under the tree: say what an undo or redo did, keep the selection alive, re-place focus. */
watch(
  model,
  (now, was) => {
    const word = lastHistory
    lastHistory = ''
    if (skipAnnounce) skipAnnounce = false
    else if (word) {
      const what = describeChange(was, now)
      say(what ? `${word}: ${what}` : `${word}.`)
    }
    // A selected node that is gone: its nearest ancestor that survives.
    const sel = lastSelected
    if (sel && !now.byId.has(sel) && was.byId.has(sel)) {
      let p = was.byId.get(sel).parentId
      while (p && !now.byId.has(p)) p = was.byId.get(p)?.parentId ?? null
      if (p) props.store.select(p)
    }
    // Focus that lost its row (the element left the page) comes back to the nearest row.
    nextTick(() => {
      if (document.activeElement === document.body && activeId.value) focusRow(activeId.value)
    })
  },
  { flush: 'post' }
)

// The menu hands focus to its nameless area when it closes; the tree row is where the keyboard belongs. An action
// chosen in the menu runs after that, so a confirm dialog opens from the row and returns to it.
let menuAction = null
function onMenuSelect(action) {
  menuAction = action
}
async function onMenuClose() {
  const action = menuAction
  menuAction = null
  const at = document.activeElement
  const lost = !at || at === document.body || at.matches('.cp-context-menu__area') || at.closest('[role="menu"]')
  if (lost || action) await focusRow(activeId.value)
  if (action) run(action, target.value, 'menu')
}

// The disabled key under the keyboard says why in plain view, not only to a screen reader.
const hintFor = ref('')
function onToolbarFocus(e) {
  const el = e.target
  const action = el?.dataset?.action
  hintFor.value = action && el.getAttribute('aria-disabled') === 'true' ? plans.value[action].reason : ''
}
function onDisabledPress(action) {
  if (!plans.value[action].enabled) say(plans.value[action].reason)
}

// ---------------------------------------------------------------- selecting and moving around

function select(row) {
  props.store.select(row.id)
}
function onRowClick(row) {
  select(row)
  focusId.value = row.id
}
function toggle(row, open = folded.value.has(row.id)) {
  if (!open) {
    // Folding a row above the focused one: the focus goes to the row that stays.
    let p = model.value.byId.get(focusId.value)?.parentId
    while (p && p !== row.id) p = model.value.byId.get(p)?.parentId
    if (p) {
      focusId.value = row.id
      if (root.value?.contains(document.activeElement)) focusRow(row.id)
    }
  }
  const next = new Set(folded.value)
  if (open) next.delete(row.id)
  else next.add(row.id)
  folded.value = next
}
const isOpen = (row) => !folded.value.has(row.id)

let typed = ''
let typedAt = 0
/** Type-ahead: letters typed together match the start of a row's name; one letter repeated cycles through its rows. */
function typeAhead(key, index) {
  const now = Date.now()
  typed = now - typedAt > 700 ? key.toLowerCase() : typed + key.toLowerCase()
  typedAt = now
  const repeated = [...typed].every((c) => c === typed[0])
  const needle = repeated ? typed[0] : typed
  const start = repeated ? index + 1 : index
  const v = visible.value
  return [...v.slice(start), ...v.slice(0, start)].find((r) => r.name.toLowerCase().startsWith(needle))
}

function onKeydown(e) {
  const el = e.target.closest?.('[role="treeitem"]')
  if (!el) return
  const v = visible.value
  const index = v.findIndex((r) => r.id === el.dataset.row)
  const row = v[index]
  if (!row) return
  const key = e.key
  const done = () => {
    e.preventDefault()
    e.stopPropagation()
  }
  const go = (i) => {
    const r = v[Math.max(0, Math.min(v.length - 1, i))]
    if (r) focusRow(r.id)
  }
  // Undo and redo belong to the app: the event is left alone and only noted.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && ['z', 'y'].includes(key.toLowerCase())) return noteHistory(e)
  // Alt+Up and Alt+Down move the row, Delete removes it, Insert adds: each acts on the row under the focus.
  if (e.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
    done()
    select(row)
    return run(key === 'ArrowUp' ? 'up' : 'down', row)
  }
  if (e.altKey || e.ctrlKey || e.metaKey) return
  if (key === 'Delete') {
    done()
    select(row)
    return run('delete', row)
  }
  if (key === 'Insert' || key === '+') {
    done()
    select(row)
    return run('add', row)
  }
  if (key === 'ContextMenu' || (key === 'F10' && e.shiftKey)) {
    select(row) // the menu acts on the selected row; the menu component handles the key itself
    return
  }
  switch (key) {
    case 'ArrowDown':
      done()
      return go(index + 1)
    case 'ArrowUp':
      done()
      return go(index - 1)
    case 'Home':
      done()
      return go(0)
    case 'End':
      done()
      return go(v.length - 1)
    case 'ArrowRight':
      done()
      if (!row.childIds.length) return
      if (!isOpen(row)) return toggle(row, true)
      return go(index + 1)
    case 'ArrowLeft':
      done()
      if (row.childIds.length && isOpen(row)) return toggle(row, false)
      if (row.parentId) return focusRow(row.parentId)
      return
    case 'Enter':
    case ' ':
      done()
      return select(row)
    default:
      if (key.length === 1 && key.trim()) {
        done()
        const hit = typeAhead(key, index)
        if (hit) focusRow(hit.id)
      }
  }
}

function onContextmenu(row) {
  // Right-click selects the row first so that the menu acts on what was clicked.
  select(row)
  focusId.value = row.id
}

// One focus stop: the context-menu area around the tree is a mouse and Shift+F10 target, not a Tab stop.
function dropAreaStop() {
  root.value?.closest('.cp-context-menu__area')?.setAttribute('tabindex', '-1')
}
onMounted(dropAreaStop)
onUpdated(dropAreaStop)
onBeforeUnmount(() => (pending.value = null))
</script>

<template>
  <div class="ns-tree">
    <CpToolbar label="Actions for the selected row" class="ns-tree__toolbar" @focusin="onToolbarFocus">
      <CpKey
        v-for="a in ACTIONS"
        :key="a"
        :label="keyLabel(a)"
        :aria-label="keyAria(a)"
        :glyph="ICONS[a]"
        :disabled="!plans[a].enabled"
        :disabled-reason-id="`${uid}-why-${a}`"
        :data-action="a"
        class="ns-tree__key"
        @press="run(a, target, 'toolbar')"
        @click.capture="onDisabledPress(a)"
      />
    </CpToolbar>
    <template v-for="a in ACTIONS" :key="a">
      <span v-if="!plans[a].enabled" :id="`${uid}-why-${a}`" class="cp-sr-only">{{ plans[a].reason }}</span>
    </template>
    <p class="ns-tree__reason" aria-hidden="true">{{ hintFor || ' ' }}</p>

    <CpContextMenu :items="menuItems" label="Tree actions" hint="" class="ns-tree__menu" @select="onMenuSelect" @close="onMenuClose">
      <div
        ref="root"
        class="ns-tree__body"
        role="tree"
        :aria-label="label"
        :aria-describedby="`${uid}-help`"
        @keydown="onKeydown"
      >
        <div
          v-for="row in visible"
          :key="row.id"
          class="ns-tree__row"
          :class="[`ns-tree__row--${row.kind}`, { 'is-selected': row.id === selectedId }]"
          role="treeitem"
          :data-row="row.id"
          :data-kind="row.kind"
          :aria-level="row.level"
          :aria-setsize="row.size"
          :aria-posinset="row.pos"
          :aria-expanded="row.childIds.length ? String(isOpen(row)) : undefined"
          :aria-selected="row.id === selectedId ? 'true' : 'false'"
          :tabindex="row.id === activeId ? 0 : -1"
          :style="{ '--ns-level': row.level - 1 }"
          @click="onRowClick(row)"
          @focus="focusId = row.id; focusIndex = visible.indexOf(row)"
          @contextmenu="onContextmenu(row)"
        >
          <span class="ns-tree__twisty" aria-hidden="true" @click.stop="row.childIds.length && toggle(row)">
            <component :is="isOpen(row) ? ChevronDown : ChevronRight" v-if="row.childIds.length" :size="16" :stroke-width="1.5" />
          </span>
          <component :is="row.icon" class="ns-tree__icon" :size="16" :stroke-width="1.5" aria-hidden="true" />
          <span class="ns-tree__name">{{ row.name }}</span>
          <span v-if="row.state" class="cp-sr-only">, </span>
          <span v-if="row.state" class="ns-tree__state" :data-state="row.state">{{ row.state }}</span>
          <span v-if="row.summary" class="cp-sr-only">, </span>
          <span v-if="row.summary" class="ns-tree__dot" aria-hidden="true">·</span>
          <span v-if="row.summary" class="ns-tree__summary">{{ row.summary }}</span>
        </div>
      </div>
    </CpContextMenu>

    <p :id="`${uid}-help`" class="cp-sr-only">
      Up and Down move, Right and Left open and close, Enter selects. Alt with Up or Down moves the piece, Delete removes it, Plus or Insert adds, Control (Command on a Mac) and Z undoes. Shift and F10 opens the actions menu.
    </p>
    <p class="ns-tree__status" role="status" aria-live="polite" data-testid="tree-status">{{ status }}</p>

    <CpAlertDialog
      v-model="confirmOpen"
      :title="pending?.plan.confirmTitle ?? 'Delete?'"
      :message="pending?.plan.confirmMessage ?? ''"
      confirm-label="Delete"
      cancel-label="Cancel"
      tone="danger"
      @confirm="onConfirm"
      @cancel="onCancelConfirm"
    />
  </div>
</template>

<style>
.ns-tree {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  gap: var(--cp-space-2);
  min-height: 0;
  height: 100%;
  font-family: var(--cp-font);
  color: var(--cp-ink);
}
.ns-tree__toolbar { display: flex; flex-wrap: wrap; gap: var(--cp-space-1); }
.ns-tree__reason { margin: 0; min-height: 1.4em; font-size: var(--cp-text-label); color: var(--cp-ink-muted); }
.ns-tree__menu { min-height: 0; display: grid; }
.ns-tree__menu .cp-context-menu__area { min-height: 0; display: grid; }
.ns-tree__body {
  min-height: 0;
  overflow: auto;
  padding: var(--cp-space-1);
  background: var(--cp-well);
  border-radius: var(--cp-radius-panel);
  box-shadow: var(--cp-well-shadow);
}
.ns-tree__row {
  display: flex;
  align-items: center;
  gap: var(--cp-space-2);
  min-height: calc(var(--cp-target) * 0.75);
  padding: 0 var(--cp-space-2);
  padding-inline-start: calc(var(--cp-space-2) + var(--ns-level, 0) * var(--cp-space-4));
  border-radius: var(--cp-radius-key);
  border-inline-start: 3px solid transparent;
  font-size: var(--cp-text-caption);
  white-space: nowrap;
  cursor: default;
  user-select: none;
}
.ns-tree__row:hover { background: var(--cp-key-lo); }
.ns-tree__row.is-selected {
  background: var(--cp-key);
  border-inline-start-color: var(--cp-blue-graphic);
  font-weight: var(--cp-weight-medium);
  box-shadow: var(--cp-key-shadow);
}
.ns-tree__row:focus { outline: none; }
.ns-tree__row:focus-visible { outline: var(--cp-focus-width) solid var(--cp-focus); outline-offset: calc(var(--cp-focus-width) * -1); }
.ns-tree__twisty { display: inline-grid; place-items: center; flex: none; inline-size: 16px; block-size: 16px; color: var(--cp-ink-muted); }
.ns-tree__icon { flex: none; color: var(--cp-ink); }
.ns-tree__name { flex: none; }
.ns-tree__state {
  flex: none;
  font-family: var(--cp-font-mono);
  font-size: var(--cp-text-label);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--cp-ink);
}
.ns-tree__state[data-state="Muted"] { color: var(--cp-ink-muted); }
.ns-tree__state[data-state="Solo"] { color: var(--cp-orange-text); }
.ns-tree__state[data-state="Playing"] { color: var(--cp-green-text); }
.ns-tree__dot { color: var(--cp-ink-muted); }
.ns-tree__summary { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--cp-ink-muted); font-size: var(--cp-text-label); }
.ns-tree__row.is-selected .ns-tree__summary { color: var(--cp-ink); }
.ns-tree__status { margin: 0; min-height: 1.4em; font-size: var(--cp-text-label); color: var(--cp-ink); }

@media (forced-colors: active) {
  .ns-tree__body { border: 1px solid CanvasText; }
  .ns-tree__row.is-selected { background: Highlight; color: HighlightText; border-inline-start-color: HighlightText; forced-color-adjust: none; }
  .ns-tree__row.is-selected .ns-tree__summary,
  .ns-tree__row.is-selected .ns-tree__state,
  .ns-tree__row.is-selected .ns-tree__icon,
  .ns-tree__row.is-selected .ns-tree__twisty { color: HighlightText; }
  .ns-tree__row:focus-visible { outline: 2px solid CanvasText; outline-offset: -4px; }
  .ns-tree__row.is-selected:focus-visible { outline-color: HighlightText; }
}
@media (prefers-reduced-motion: reduce) {
  .ns-tree__row { transition: none; }
}
</style>
