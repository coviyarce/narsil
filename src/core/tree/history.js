// Undo and redo over commands (PLAN 3.7: "the knob's change event commits one undo step").
// A command is a function (program) => Done | Refused. Repeated results carrying the same `coalesceKey`
// (setProp on one property) fold into one step until `commit()` is called (the knob's change event), another
// command runs, or the user undoes or redoes.

/** @typedef {import('../../contracts/tree').Program} Program */

/**
 * @param {Program} initial
 * @param {{ limit?: number }} [opts] how many undo steps to keep (default 200)
 */
export function createHistory(initial, { limit = 200 } = {}) {
  let current = initial
  /** @type {Program[]} programs to go back to, newest last */
  let undoStack = []
  /** @type {Program[]} programs to go forward to, newest last */
  let redoStack = []
  /** @type {string | null} the key of the step still open for coalescing */
  let open = null

  return {
    get program() {
      return current
    },
    get canUndo() {
      return undoStack.length > 0
    },
    get canRedo() {
      return redoStack.length > 0
    },
    /** Run a command. A refusal changes nothing and is returned as is. @param {(p: Program) => any} command */
    apply(command) {
      const result = command(current)
      if (result.refused) return result
      const key = result.coalesceKey ?? null
      if (key && key === open) {
        current = result.program // same knob, same step: keep the first inverse
      } else {
        undoStack.push(result.inverse)
        if (undoStack.length > limit) undoStack.shift()
        current = result.program
        open = key
      }
      redoStack = []
      return result
    },
    /** Close the open step: the next change to the same property starts a new one. */
    commit() {
      open = null
    },
    /** @returns {Program | null} the program after undoing, or null when there is nothing to undo */
    undo() {
      open = null
      const back = undoStack.pop()
      if (!back) return null
      redoStack.push(current)
      current = back
      return current
    },
    /** @returns {Program | null} */
    redo() {
      open = null
      const fwd = redoStack.pop()
      if (!fwd) return null
      undoStack.push(current)
      current = fwd
      return current
    }
  }
}
