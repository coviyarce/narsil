<script setup>
// NsScope (PLAN 4.7): the live waveform of the master. A canvas that calls engine.readScope(Float32Array) on the
// shared frame loop, sharp at any device pixel ratio, with a fixed height so nothing shifts. 2 fps under reduced
// motion. The wave is drawn in the colour of the canvas (`color`), read from the tokens, not hard-coded.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { subscribeFrame, throttled } from './frameLoop.js'
import { useReducedMotion } from './motion.js'

const props = defineProps({
  /** The engine: readScope(buf). */
  engine: { type: Object, required: true },
  height: { type: Number, default: 96 },
  /** Samples read per frame. */
  size: { type: Number, default: 1024 },
  reducedMotion: { type: Boolean, default: undefined }
})

const canvas = ref(null)
const reduced = useReducedMotion(() => props.reducedMotion)
const buf = new Float32Array(props.size)
let ctx = null
let ink = ''
let dim = ''
let width = 0
let dpr = 1
let ro = null
let stop = null
let scheme = null

function readColours() {
  if (!canvas.value || typeof getComputedStyle !== 'function') return
  const cs = getComputedStyle(canvas.value)
  ink = cs.color
  dim = cs.getPropertyValue('--cp-oled-line').trim() || ink
}

function resize() {
  const el = canvas.value
  if (!el) return
  dpr = (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1
  width = Math.max(1, Math.round(el.clientWidth || el.getBoundingClientRect?.().width || 0))
  el.width = Math.round(width * dpr)
  el.height = Math.round(props.height * dpr)
  readColours()
  draw()
}

function draw() {
  if (!ctx) return
  props.engine.readScope(buf)
  const h = props.height
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, h)
  ctx.lineWidth = 1
  ctx.strokeStyle = dim
  ctx.beginPath()
  ctx.moveTo(0, h / 2)
  ctx.lineTo(width, h / 2)
  ctx.stroke()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = ink
  ctx.lineJoin = 'round'
  ctx.beginPath()
  const n = buf.length
  for (let x = 0; x < width; x++) {
    const v = Math.max(-1, Math.min(1, buf[Math.min(n - 1, Math.floor((x / width) * n))] || 0))
    const y = h / 2 - v * (h / 2 - 2)
    if (x === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
}

const frame = throttled(draw, () => (reduced() ? 500 : 0)) // 2 fps under reduced motion

onMounted(() => {
  ctx = canvas.value?.getContext?.('2d') ?? null
  resize()
  if (typeof ResizeObserver === 'function' && canvas.value) {
    ro = new ResizeObserver(resize)
    ro.observe(canvas.value)
  }
  stop = subscribeFrame(frame)
  scheme = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
  scheme?.addEventListener?.('change', resize) // the tokens change with the theme, the canvas must take them again
})
onBeforeUnmount(() => {
  stop?.()
  scheme?.removeEventListener?.('change', resize)
  ro?.disconnect()
})
</script>

<template>
  <canvas ref="canvas" class="ns-scope" role="img" aria-label="Live waveform of the master output" :style="{ height: `${height}px` }"></canvas>
</template>

<style>
.ns-scope { display: block; width: 100%; color: var(--cp-blue-graphic); --cp-scope-grid: var(--cp-oled-line); }
@media (forced-colors: active) {
  .ns-scope { color: CanvasText; forced-color-adjust: none; }
}
</style>
