// Project files (PLAN 4.4): the helpers behind the Project dialog. Pure functions, no DOM except `downloadFile`.
// A project file is the program tree as JSON, exactly what the store autosaves; a `.strudel` file is the printed
// code in export mode (the voice is a comment, so the file still says what it was).

import { validateProgram } from '../../core/tree/index.js'
import { print } from '../../core/print/index.js'

/** @typedef {import('../../contracts/tree').Program} Program */

const isObj = (/** @type {any} */ x) => !!x && typeof x === 'object' && !Array.isArray(x)

/** A file-name stem from the project name: "Trance sketch" becomes "trance-sketch". */
export function fileStem(/** @type {Program} */ program) {
  const stem = String(program?.meta?.name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return stem || 'narsil-project'
}

/** The printed program for a `.strudel` file or the clipboard (export mode). */
export function exportCode(/** @type {Program} */ program, /** @type {any} */ manifest) {
  return print(program, manifest, 'export').code
}

/** The project as a JSON file body. */
export function projectJson(/** @type {Program} */ program) {
  return JSON.stringify(program, null, 2) + '\n'
}

/**
 * Read a project file. Returns { program } when it is sound, or { error } in plain words saying what is wrong.
 * Pins and tags that point at nodes that do not exist are left for the store, which drops them on load.
 * @returns {{ program: Program } | { error: string }}
 */
export function parseProject(/** @type {string} */ text, /** @type {any} */ manifest) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    return { error: `That file is not valid JSON, so it cannot be a Narsil project (${/** @type {any} */ (e)?.message ?? 'parse error'}).` }
  }
  if (!isObj(parsed) || parsed.type !== 'program') return { error: 'That file is JSON, but it is not a Narsil project.' }
  const problems = validateProgram(parsed, manifest)
  if (problems.length) return { error: `That project file has a problem: ${problems[0].message}.` }
  const m = parsed.meta
  if (!isObj(m)) return { error: 'That project file has a problem: its settings (meta) are missing.' }
  if (typeof m.name !== 'string') return { error: 'That project file has a problem: the project name must be text.' }
  if (typeof m.nextId !== 'number') return { error: 'That project file has a problem: nextId must be a number.' }
  if (!Array.isArray(m.pinned)) return { error: 'That project file has a problem: pinned must be a list.' }
  for (const k of ['tags', 'displayNames', 'colors']) if (!isObj(m[k])) return { error: `That project file has a problem: ${k} must be an object.` }
  if (!Array.isArray(parsed.children) || !isObj(parsed.voice)) return { error: 'That project file has a problem: its tracks or voice are missing.' }
  return { program: parsed }
}

/** Save text as a file through the browser. */
export function downloadFile(/** @type {string} */ name, /** @type {string} */ text, /** @type {string} */ type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.hidden = true
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Put text on the clipboard. Resolves false when the browser does not allow it. */
export async function copyText(/** @type {string} */ text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
