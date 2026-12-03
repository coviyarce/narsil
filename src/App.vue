<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import {
  CpTopBar, CpChassis, CpDisplay, CpStereoMeter, CpSequencer, CpTransport, CpKnob, CpStatusLight,
  CpCard, CpTimeline, CpButton, CpSelect, CpSwitch, CpInlineMessage, CpTag, CpLink
} from '@coviyarce/covi-pi-1-design'
import { ArrowRight, Mic, Boxes, GitBranch, SlidersHorizontal, MonitorDot } from 'lucide-vue-next'
import CodeOled from './components/CodeOled.vue'
import { TRACKS, generate } from './codegen.js'
import { createEngine, STEPS } from './audio/engine.js'

// ---- Pattern state: a trance groove in G minor, close to the reference video ----
const row = (on) => Array.from({ length: STEPS }, (_, i) => on.includes(i))
const state = reactive({
  bpm: 140,
  cutoff: 45,
  resonance: 60,
  delay: 35,
  pattern: {
    kick: row([0, 4, 8, 12]),
    hat: row([2, 6, 10, 14]),
    clap: row([4, 12]),
    acid: row([0, 1, 3, 4, 6, 7, 8, 9, 11, 12, 14, 15])
  },
  // Scale degrees per step (7 = octave), the "<0 4 0 9 7>" feel of the video, flattened to one bar.
  notes: [0, 0, 7, 0, 4, 0, 9, 7, 0, 0, 7, 0, 4, 3, 9, 7],
  mute: [],
  solo: []
})

const playing = ref(false)
const playhead = ref(-1)
const scope = shallowRef(new Array(160).fill(0))
const out = reactive({ left: -Infinity, right: -Infinity })
const code = computed(() => generate(state))

const engine = createEngine({ getState: () => state, onStep: (s) => (playhead.value = s) })

async function setPlaying(on) {
  playing.value = on
  if (on) await engine.start()
  else engine.stop()
}

// ---- Microphone: Meet-style, permission first, then pick the device ----
const mic = reactive({ state: 'off', devices: [], device: null, level: -Infinity, monitor: false, error: '' })

async function connectMic() {
  mic.error = ''
  try {
    mic.state = 'asking'
    const id = await engine.openMic(mic.device)
    mic.devices = await engine.listInputs()
    mic.device = id || mic.devices[0]?.value || null
    mic.state = 'on'
  } catch (e) {
    mic.state = 'off'
    mic.error = e?.name === 'NotAllowedError'
      ? 'Microphone permission was blocked. Allow it in the browser’s site settings, then try again.'
      : `The microphone could not start (${e?.name || 'error'}).`
  }
}
async function pickMic(id) {
  mic.device = id
  if (mic.state === 'on') {
    await engine.openMic(id)
    engine.monitorMic(mic.monitor)
  }
}
function setMonitor(on) {
  mic.monitor = on
  engine.monitorMic(on)
}
async function onDeviceChange() {
  if (mic.state === 'on') mic.devices = await engine.listInputs()
}

// ---- Animation loop: playhead, scope and meters ----
let raf = 0
let last = 0
function frame(t) {
  raf = requestAnimationFrame(frame)
  engine.poll()
  if (t - last < 33) return // ~30 fps is plenty for the read-outs
  last = t
  if (playing.value || mic.state === 'on') {
    scope.value = engine.scope(160)
    const l = engine.levels()
    out.left = l.left
    out.right = l.right
    if (mic.state === 'on') mic.level = engine.micLevel()
  }
}
onMounted(() => {
  raf = requestAnimationFrame(frame)
  navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  engine.stop()
  engine.closeMic()
  navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange)
})

const hz = computed(() => Math.round(200 + state.cutoff * state.cutoff * 0.9))

/** The integrated app, next to this page (the base path is '/' on narsil.covilabs.com). */
const appHref = `${import.meta.env.BASE_URL}app/`

const pieces = [
  { icon: Boxes, title: 'Palette', eyebrow: '01', text: 'Every Strudel function becomes a piece: sounds, patterns, transforms, effects. Drag one in, like a button onto a Swing form.', tags: ['s()', 'n()', 'every', 'jux', 'lpf', 'room'] },
  { icon: GitBranch, title: 'Tree', eyebrow: '02', text: 'Pieces nest into a tree: a track is a sound, then a pattern, then transforms, then effects. Stack tracks, arrange sections.', tags: ['stack', 'cat', 'arrange'] },
  { icon: SlidersHorizontal, title: 'Inspector', eyebrow: '03', text: 'Select a piece and edit its properties with real hardware: knobs, the step sequencer, the piano, the XY pad.', tags: ['knob', 'sequencer', 'piano', 'xy'] },
  { icon: MonitorDot, title: 'Screen', eyebrow: '04', text: 'The black screen always shows the code Narsil writes for you, the piece you selected, and the live sound wave.', tags: ['code', 'scope', 'meters'] }
]

const roadmap = [
  { id: 1, time: 'Dec 1', title: 'Plan', text: 'Reference video analysed, mega plan drafted and reviewed.', status: 'done' },
  { id: 2, time: 'Phase 0', title: 'Spike', text: 'Real Strudel inside Vue, live knobs, scope, voice channel, recording: done.', status: 'done' },
  { id: 3, time: '0.1 jam', title: 'Playable', text: 'Palette, rack, tree, inspector and generated code, Perform and voice, together in one app.', status: 'active' },
  { id: 4, time: 'v1', title: 'Round-trip', text: 'Edit the code by hand and watch the tree follow; piano roll; arrangement.' }
]
</script>

<template>
  <CpTopBar brand="Narsil" main-id="main" :sticky="true">
    <template #actions>
      <CpStatusLight text="Forging · work in progress" status="active" pulse size="sm" />
    </template>
  </CpTopBar>

  <main id="main" class="page">
    <header class="intro">
      <p class="intro__eyebrow">narsil.covilabs.com · preview</p>
      <h1 class="intro__title">Build sound like a GUI builder.<br /><span>The code writes itself.</span></h1>
      <p class="intro__lede">
        Narsil turns Strudel into a workstation: pick pieces from a palette, nest them into a tree, shape them with
        knobs and keys, and watch the code appear on the black screen. The blade is being reforged; this page is a
        working sketch. Press play, flip steps, turn knobs.
      </p>
      <p class="intro__cta">
        <CpButton variant="primary" size="lg" :href="appHref" :icon-end="ArrowRight">Open Narsil</CpButton>
      </p>
    </header>

    <CpChassis as="section" label="Narsil preview instrument" hero grille="top-end" class="rig">
      <div class="rig__top">
        <CodeOled class="rig__code" :lines="code" :playhead="playhead" label="Generated Strudel" />
        <div class="rig__side">
          <CpDisplay label="Scope" variant="wave" :samples="scope" description="Live waveform of the output." />
          <CpStereoMeter label="Output" :left="out.left" :right="out.right" />
        </div>
      </div>

      <div class="rig__controls">
        <CpTransport :playing="playing" @update:playing="setPlaying" @stop="setPlaying(false)" :show-status="true" label="Transport" />
        <div class="rig__knobs">
          <CpKnob v-model="state.bpm" label="Tempo" :min="100" :max="160" color="white" :format="(v) => `${v} BPM`" />
          <CpKnob v-model="state.cutoff" label="Cutoff" color="blue" :format="() => `${hz} Hz`" />
          <CpKnob v-model="state.resonance" label="Resonance" color="green" :format="(v) => `${v}%`" />
          <CpKnob v-model="state.delay" label="Delay" color="orange" :format="(v) => `${v}%`" />
        </div>
      </div>

      <CpSequencer
        label="Pattern A"
        :tracks="TRACKS"
        :steps="16"
        v-model="state.pattern"
        v-model:mute="state.mute"
        v-model:solo="state.solo"
        :playhead="playhead"
      />
    </CpChassis>

    <section class="block" aria-labelledby="how">
      <h2 id="how" class="block__title">How Narsil will work</h2>
      <p class="block__lede">Like the NetBeans form designer for Java Swing: you build, the source follows.</p>
      <div class="pieces">
        <CpCard v-for="p in pieces" :key="p.title" :title="p.title" :heading-level="3">
          <template #eyebrow><span class="piece__eyebrow"><component :is="p.icon" :size="16" aria-hidden="true" /> {{ p.eyebrow }}</span></template>
          <p>{{ p.text }}</p>
          <template #footer>
            <ul class="piece__tags" :aria-label="`${p.title} examples`">
              <li v-for="t in p.tags" :key="t"><CpTag :label="t" /></li>
            </ul>
          </template>
        </CpCard>
      </div>
    </section>

    <section class="block" aria-labelledby="voice">
      <h2 id="voice" class="block__title"><Mic :size="22" aria-hidden="true" /> Your voice</h2>
      <p class="block__lede">Sing over the pattern. Allow the microphone first, then choose which one, like in a video call.</p>
      <CpChassis class="mic" :panel="false">
        <div class="mic__row">
          <CpButton v-if="mic.state !== 'on'" variant="primary" :icon-start="Mic" :loading="mic.state === 'asking'" loading-label="Waiting for permission" @click="connectMic">
            Allow microphone
          </CpButton>
          <CpSelect
            v-else
            label="Microphone"
            :options="mic.devices"
            :model-value="mic.device"
            @update:model-value="pickMic"
          />
          <CpSwitch :model-value="mic.monitor" :disabled="mic.state !== 'on'" label="Hear my voice" hint="Use headphones, or the speakers will feed back." @update:model-value="setMonitor" />
        </div>
        <CpStereoMeter label="Microphone" :left="mic.level" :right="mic.level" />
        <CpInlineMessage v-if="mic.error" tone="danger">{{ mic.error }}</CpInlineMessage>
      </CpChassis>
    </section>

    <section class="block" aria-labelledby="road">
      <h2 id="road" class="block__title">Forge log</h2>
      <CpTimeline :items="roadmap" orientation="horizontal" label="Narsil roadmap" pending="Andúril" pending-label="Coming" />
      <p class="forge__try">Try it: <CpLink :href="appHref">/app/</CpLink></p>
    </section>

    <footer class="foot">
      <p><a href="/spike/">Phase 0 spike: real Strudel, the voice channel, scope and recording →</a></p>
      <p>This page still uses a small Web Audio stand-in; the spike above runs real Strudel. Built with the Covi-pi-1 Design system. Strudel is AGPL-3.0, so Narsil is too: the source is on GitHub (coviyarce/narsil).</p>
    </footer>
  </main>
</template>
