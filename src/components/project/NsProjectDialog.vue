<script setup>
// The Project dialog (PLAN 4.4): start a new project from a template (with a confirmation, because it replaces the
// current one), export the printed code as a `.strudel` file or to the clipboard, download the project as JSON,
// and load a project JSON file with validation. Loading and starting new write the program into `storage` under
// `storageKey` and call `store.load()`, which validates it again, resets history and re-syncs the engine.
//
// Props:  store       the store (program ref, load)
//         manifest    the piece manifest (printing and validation)
//         modelValue  whether the dialog is open (v-model)
//         templates   [{ id, name, build(manifest) }]; default: the core templates (Trance sketch, Empty)
//         storage     where the store autosaves; default localStorage
//         storageKey  default: the store's STORAGE_KEY
//         download    (name, text, mime) => void; default: a browser download
//         copy        (text) => Promise<boolean>; default: the clipboard
// Events: update:modelValue, loaded ({ name }) after a new project or a loaded file replaced the current one
import { computed, ref } from 'vue'
import { CpAlert, CpAlertDialog, CpButton, CpDialog, CpList, CpListItem } from '@coviyarce/covi-pi-1-design'
import { STORAGE_KEY } from '../../app/store/index.js'
import { templates as coreTemplates } from '../../core/snippets/index.js'
import { copyText, downloadFile, exportCode, fileStem, parseProject, projectJson } from './projectFile.js'

const props = defineProps({
  store: { type: Object, required: true },
  manifest: { type: Object, required: true },
  modelValue: { type: Boolean, default: false },
  templates: { type: Array, default: () => coreTemplates },
  storage: { type: Object, default: undefined },
  storageKey: { type: String, default: STORAGE_KEY },
  download: { type: Function, default: downloadFile },
  copy: { type: Function, default: copyText }
})
const emit = defineEmits(['update:modelValue', 'loaded'])

const program = computed(() => props.store.program.value)
const projectName = computed(() => program.value.meta?.name || 'Untitled')

const notice = ref('') // what just happened, in words
const problem = ref('') // what went wrong, in words
const say = (/** @type {string} */ ok) => {
  notice.value = ok
  problem.value = ''
}
const fail = (/** @type {string} */ why) => {
  problem.value = why
  notice.value = ''
}

// ------------------------------------------------------------ replace the project
function storageOrNull() {
  if (props.storage) return props.storage
  try {
    return localStorage
  } catch {
    return null
  }
}

/** Make `next` the current project: through the store's own load, so history, selection and the engine follow. */
function replaceWith(/** @type {any} */ next, /** @type {string} */ what) {
  const storage = storageOrNull()
  if (!storage) return fail('This browser does not allow Narsil to keep a project, so it cannot be replaced here.')
  try {
    storage.setItem(props.storageKey, JSON.stringify(next))
  } catch {
    return fail('The browser has no room to keep the project, so nothing was changed.')
  }
  const res = props.store.load()
  if (res?.problem) return fail(`The project could not be opened: ${res.problem}.`)
  say(what)
  emit('loaded', { name: props.store.program.value.meta?.name ?? '' })
  emit('update:modelValue', false)
}

// New from a template, after a confirmation.
const chosen = ref(/** @type {any} */ (null))
const confirmOpen = ref(false)
const askNew = (/** @type {any} */ t) => {
  chosen.value = t
  confirmOpen.value = true
}
function confirmNew() {
  const t = chosen.value
  chosen.value = null
  confirmOpen.value = false
  if (t) replaceWith(t.build(props.manifest), `Started a new project from ${t.name}.`)
}

// ------------------------------------------------------------ export
const code = computed(() => exportCode(program.value, props.manifest))
function exportStrudel() {
  props.download(`${fileStem(program.value)}.strudel`, code.value, 'text/plain')
  say(`Downloaded ${fileStem(program.value)}.strudel.`)
}
async function copyCode() {
  const ok = await props.copy(code.value)
  if (ok) say('Copied the code. Paste it into strudel.cc.')
  else fail('Your browser did not allow copying. Download the .strudel file instead.')
}
function downloadJson() {
  props.download(`${fileStem(program.value)}.json`, projectJson(program.value), 'application/json')
  say(`Downloaded ${fileStem(program.value)}.json.`)
}

// ------------------------------------------------------------ load
const fileInput = ref(/** @type {HTMLInputElement | null} */ (null))
async function onFile(/** @type {Event} */ e) {
  const input = /** @type {HTMLInputElement} */ (e.target)
  const file = input.files?.[0]
  if (!file) return
  let text
  try {
    text = await file.text()
  } catch {
    input.value = ''
    return fail('That file could not be read.')
  }
  input.value = '' // so the same file can be chosen again
  loadText(text, file.name)
}

/** Check a project file's text and, when it is sound, make it the current project. */
function loadText(/** @type {string} */ text, /** @type {string} */ fileName = 'the file') {
  const res = parseProject(text, props.manifest)
  if ('error' in res) return fail(res.error)
  replaceWith(res.program, `Loaded ${res.program.meta.name || fileName}.`)
}
defineExpose({ loadText })
</script>

<template>
  <CpDialog :model-value="modelValue" title="Project" size="md" @update:model-value="emit('update:modelValue', $event)">
    <div class="ns-project">
      <p class="ns-project__name">Current project: <strong>{{ projectName }}</strong></p>

      <section class="ns-project__section" aria-labelledby="ns-project-new">
        <h3 id="ns-project-new" class="ns-project__h">Start a new project</h3>
        <CpList variant="panel">
          <CpListItem v-for="t in templates" :key="t.id" :title="t.name">
            <template #trailing>
              <CpButton size="sm" @click="askNew(t)">New from {{ t.name }}</CpButton>
            </template>
          </CpListItem>
        </CpList>
      </section>

      <section class="ns-project__section" aria-labelledby="ns-project-export">
        <h3 id="ns-project-export" class="ns-project__h">Export</h3>
        <p class="ns-project__text">The code is plain Strudel. You can paste it into strudel.cc.</p>
        <div class="ns-project__row">
          <CpButton @click="exportStrudel">Export .strudel</CpButton>
          <CpButton @click="copyCode">Copy code</CpButton>
        </div>
      </section>

      <section class="ns-project__section" aria-labelledby="ns-project-file">
        <h3 id="ns-project-file" class="ns-project__h">Project file</h3>
        <p class="ns-project__text">A project file keeps everything: tracks, pieces, pins and the voice.</p>
        <div class="ns-project__row">
          <CpButton @click="downloadJson">Download project JSON</CpButton>
          <CpButton @click="fileInput?.click()">Load project JSON</CpButton>
          <input ref="fileInput" class="ns-project__file" type="file" accept=".json,application/json" tabindex="-1" aria-hidden="true" @change="onFile" />
        </div>
      </section>

      <p class="ns-project__notice" role="status" data-notice>{{ notice }}</p>
      <CpAlert v-if="problem" tone="danger" title="That did not work" live="alert" data-problem>{{ problem }}</CpAlert>
    </div>
    <template #footer>
      <CpButton @click="emit('update:modelValue', false)">Done</CpButton>
    </template>
  </CpDialog>

  <CpAlertDialog
    v-model="confirmOpen"
    title="Replace the current project?"
    :message="`Starting a new project replaces ${projectName}. It cannot be brought back, so download it first if you want to keep it.`"
    confirm-label="Replace project"
    cancel-label="Keep this project"
    @confirm="confirmNew"
  />
</template>

<style>
.ns-project { display: grid; gap: var(--cp-space-4); }
.ns-project__name, .ns-project__text, .ns-project__notice { margin: 0; color: var(--cp-ink); }
.ns-project__section { display: grid; gap: var(--cp-space-2); }
.ns-project__h { margin: 0; font-size: var(--cp-text-md, 1rem); }
.ns-project__row { display: flex; gap: var(--cp-space-3); flex-wrap: wrap; }
.ns-project__file { display: none; }
</style>
