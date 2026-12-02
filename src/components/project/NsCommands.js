// The command list for CpCommandPalette (PLAN 4.4). Plain functions, no Vue: the shell builds it once with the
// store and the actions it wants to hand over, wraps `groups()` in a computed (it reads store.state, so it follows
// Play/Stop and Undo/Redo) and runs a chosen item with `run(id)`.
//
//   const commands = createCommands({ store, manifest, actions: { openPalette, openProject, openAbout, openVoice } })
//   <CpCommandPalette :groups="commands.groups()" @select="(item) => commands.run(item.id)" />
//
// actions.openPalette(pieceId)      open the piece Palette, with that piece found
// actions.openProject(section)      open the Project dialog; section is 'export' for the Export command
// actions.openAbout(), actions.openVoice()
// run(id) returns { ok: true } or { ok: false, message } (for a toast) and never throws.

/** @typedef {{ id: string, label: string, hint?: string, shortcut?: string, keywords?: string[] }} CommandItem */

export function createCommands({ store, manifest, actions = {} }) {
  const call = (/** @type {string} */ name, /** @type {any[]} */ ...args) => {
    const fn = /** @type {any} */ (actions)[name]
    if (typeof fn !== 'function') return { ok: false, message: 'That is not available yet.' }
    fn(...args)
    return { ok: true }
  }

  /** Pieces a person can add, by label. Globals (the master, the voice) are not pieces to add. */
  function addable() {
    return manifest.pieces.filter((p) => p.kind !== 'global').sort((a, b) => a.label.localeCompare(b.label))
  }

  /** @returns {{ label: string, items: CommandItem[] }[]} */
  function groups() {
    const playing = !!store.state.playing
    return [
      {
        label: 'Play',
        items: [
          { id: 'play-stop', label: playing ? 'Stop' : 'Play', hint: playing ? 'Stop the music' : 'Start the music', shortcut: 'Space', keywords: ['start', 'pause', 'transport'] }
        ]
      },
      {
        label: 'Edit',
        items: [
          { id: 'undo', label: 'Undo', hint: store.state.canUndo ? 'Take back the last change' : 'Nothing to undo', shortcut: 'Ctrl Z' },
          { id: 'redo', label: 'Redo', hint: store.state.canRedo ? 'Bring back the change' : 'Nothing to redo', shortcut: 'Ctrl Shift Z' }
        ]
      },
      {
        label: 'Add a piece',
        items: addable().map((p) => ({ id: `add:${p.id}`, label: `Add ${p.label}`, hint: p.group, keywords: [p.id, ...(p.aliases ?? []), p.kind] }))
      },
      {
        label: 'Project',
        items: [
          { id: 'export', label: 'Export', hint: 'Download or copy the code', keywords: ['strudel', 'copy', 'download', 'save', 'code'] },
          { id: 'project', label: 'Project', hint: 'New, load, download', keywords: ['new', 'load', 'open', 'json', 'template'] },
          { id: 'voice', label: 'Voice', hint: 'Microphone, monitor and effects', keywords: ['microphone', 'mic', 'sing', 'input', 'output'] },
          { id: 'about', label: 'About', hint: 'Credits and licences', keywords: ['licence', 'license', 'credits', 'agpl'] }
        ]
      }
    ]
  }

  function run(/** @type {string} */ id) {
    try {
      if (id === 'play-stop') {
        if (store.state.playing) store.stop()
        else store.play()
        return { ok: true }
      }
      if (id === 'undo' || id === 'redo') {
        const r = store[id]()
        return r?.refused ? { ok: false, message: r.refused } : { ok: true }
      }
      if (id.startsWith('add:')) return manifest.byId(id.slice(4)) ? call('openPalette', id.slice(4)) : { ok: false, message: 'That piece does not exist.' }
      if (id === 'export') return call('openProject', 'export')
      if (id === 'project') return call('openProject')
      if (id === 'voice') return call('openVoice')
      if (id === 'about') return call('openAbout')
      return { ok: false, message: `There is no command called '${id}'.` }
    } catch (e) {
      return { ok: false, message: String(/** @type {any} */ (e)?.message ?? e) }
    }
  }

  return { groups, run }
}
