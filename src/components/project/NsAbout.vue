<script setup>
// About Narsil (PLAN 9.2): what it is, the credits and licences. The credit lines and the sample licences are
// rendered from the licence files themselves (LICENCES.md, or samples/LICENCES.md when that file exists), so the
// words here never drift from the record. Includes the Strudel AGPL notice with the source policy and the
// Covi-pi-1 CC BY 4.0 credit.
//
// Props:  modelValue  whether the dialog is open (v-model)
//         version     e.g. '0.1.0' (optional)
//         commit      the build's commit hash (optional)
//         sourceUrl   the link to the source (default: the GitHub repository)
//         licences    the licence text to show instead of the bundled files (tests)
//         publicBuild list only the sample packs the public build loads (default: the build flag)
// Events: update:modelValue
import { computed } from 'vue'
import { CpButton, CpDialog } from '@coviyarce/covi-pi-1-design'
import rootLicences from '../../../LICENCES.md?raw'
import { creditLines, renderMarkdown } from './mdLite.js'
import { publicLicenceMarkdown } from './publicLicences.js'
import sampleManifest from '../../../samples/manifest.json'
import { PUBLIC_BUILD } from '../../app/build.js'

/** Where the complete source of Narsil lives (AGPL-3.0-or-later). */
const SOURCE_URL = 'https://github.com/coviyarce/narsil'

// The mirror's own copy wins when it is in the repository; the root file is the record otherwise.
const mirrored = import.meta.glob('../../../samples/LICENCES.md', { query: '?raw', import: 'default', eager: true })
const bundled = /** @type {string} */ (Object.values(mirrored)[0] ?? rootLicences)

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  version: { type: String, default: '' },
  commit: { type: String, default: '' },
  sourceUrl: { type: String, default: SOURCE_URL },
  licences: { type: String, default: '' },
  /** The public build lists only the sample packs it loads. */
  publicBuild: { type: Boolean, default: PUBLIC_BUILD }
})
const emit = defineEmits(['update:modelValue'])

const text = computed(() => props.licences || (props.publicBuild ? publicLicenceMarkdown(sampleManifest) : bundled))
// The public build credits every pack it loads (the courtesy credits too), not only the ones that require it.
const credits = computed(() => {
  const required = creditLines(text.value)
  if (props.licences || !props.publicBuild) return required
  const all = sampleManifest.packs.filter((p) => p.public === true).map((p) => p.credit)
  return [...new Set([...required, ...all])]
})
const licenceHtml = computed(() => renderMarkdown(text.value))
</script>

<template>
  <CpDialog :model-value="modelValue" title="About Narsil" size="lg" @update:model-value="emit('update:modelValue', $event)">
    <div class="ns-about">
      <section aria-labelledby="ns-about-what">
        <h3 id="ns-about-what" class="ns-about__h">What Narsil is</h3>
        <p>
          Narsil is a visual music workstation. You build a track from pieces, and Narsil writes the Strudel code for you,
          plays it, and lets you sing over it with a microphone. The code is always yours to copy and read.
        </p>
        <p v-if="version || commit" class="ns-about__build" data-build>
          <template v-if="version">Version {{ version }}</template>
          <template v-if="version && commit"> · </template>
          <template v-if="commit">Build {{ commit }}</template>
        </p>
      </section>

      <section aria-labelledby="ns-about-credits">
        <h3 id="ns-about-credits" class="ns-about__h">Credits</h3>
        <ul class="ns-about__credits" data-credits>
          <li v-for="c in credits" :key="c">{{ c }}</li>
          <li>
            Interface made with “Covi-pi-1 Design” by Luis Carlos Covilla Yarce, CC BY 4.0,
            <a href="https://coviyarce.github.io/covi-pi-1/" rel="noopener noreferrer">https://coviyarce.github.io/covi-pi-1/</a>
          </li>
        </ul>
        <p>Every sample pack is free to use and redistribute. Their licences are listed below.</p>
      </section>

      <section aria-labelledby="ns-about-strudel">
        <h3 id="ns-about-strudel" class="ns-about__h">Strudel and the source</h3>
        <p data-agpl>
          Narsil is built on <a href="https://strudel.cc" rel="noopener noreferrer">Strudel</a> (by the Strudel contributors), which is free software under the
          GNU Affero General Public License, version 3 or later (AGPL-3.0-or-later). Narsil as a whole is therefore also
          offered under the AGPL-3.0-or-later.
        </p>
        <p data-source-policy>
          Source code:
          <a :href="sourceUrl" rel="noopener noreferrer">{{ sourceUrl }}</a>
          (AGPL-3.0-or-later, because it includes Strudel). Anyone who uses Narsil can get the complete source of the
          running version there.
        </p>
      </section>

      <section aria-labelledby="ns-about-licences">
        <h3 id="ns-about-licences" class="ns-about__h">Sample licences</h3>
        <details class="ns-about__details">
          <summary>Show the full licence record</summary>
          <div class="ns-about__licences" role="region" aria-label="Licence record" tabindex="0" data-licences v-html="licenceHtml"></div>
        </details>
      </section>
    </div>
    <template #footer>
      <CpButton @click="emit('update:modelValue', false)">Close</CpButton>
    </template>
  </CpDialog>
</template>

<style>
.ns-about { display: grid; gap: var(--cp-space-4); }
.ns-about p, .ns-about ul { margin: 0 0 var(--cp-space-2); color: var(--cp-ink); }
.ns-about__h { margin: 0 0 var(--cp-space-2); font-size: var(--cp-text-md, 1rem); }
.ns-about__credits { padding-left: var(--cp-space-5, 1.25rem); display: grid; gap: var(--cp-space-1); }
.ns-about__build { font-family: var(--cp-font-mono, monospace); }
.ns-about a { color: var(--cp-link, inherit); text-decoration: underline; }
.ns-about__details summary { cursor: pointer; padding: var(--cp-space-1) 0; }
.ns-about__licences { max-height: 40vh; overflow: auto; padding: var(--cp-space-3); border: 1px solid var(--cp-border, currentColor); border-radius: var(--cp-radius-sm, 4px); }
.ns-about__licences h4, .ns-about__licences h5, .ns-about__licences h6 { margin: var(--cp-space-3) 0 var(--cp-space-1); }
.ns-about__licences table { border-collapse: collapse; width: 100%; }
.ns-about__licences th, .ns-about__licences td { text-align: left; vertical-align: top; padding: var(--cp-space-1) var(--cp-space-2); border-bottom: 1px solid var(--cp-border, currentColor); }
.ns-about__licences code { font-family: var(--cp-font-mono, monospace); overflow-wrap: anywhere; }
</style>
