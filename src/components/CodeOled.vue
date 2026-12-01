<script setup>
// The OLED code read-out: generated Strudel code on black glass, with the playing step boxed in every
// track (like Strudel's live highlighting) and knob values drawn as inline slider widgets.
// It is a read-out, not an editor: the plain code is offered as text for screen readers and copying.
import { computed } from 'vue'
import { toText } from '../codegen.js'

const props = defineProps({
  lines: { type: Array, required: true },
  playhead: { type: Number, default: -1 },
  label: { type: String, default: 'Code' }
})
const text = computed(() => toText(props.lines))
const lineClass = (line) => {
  const p = line.find((s) => s.kind === 'mute' || s.kind === 'solo')
  return p ? `is-${p.kind}` : ''
}
</script>

<template>
  <figure class="code-oled" :aria-label="label">
    <figcaption class="code-oled__head">
      <span class="code-oled__title">{{ label }}</span>
      <span class="code-oled__step" aria-hidden="true">{{ playhead >= 0 ? `STEP ${String(playhead + 1).padStart(2, '0')}/16` : 'STOPPED' }}</span>
    </figcaption>
    <pre class="cp-sr-only">{{ text }}</pre>
    <ol class="code-oled__lines" aria-hidden="true">
      <li v-for="(line, n) in lines" :key="n" :class="lineClass(line)">
        <span class="code-oled__ln">{{ n + 1 }}</span>
        <span class="code-oled__src"><template v-for="(s, k) in line" :key="k"><span
              v-if="s.kind === 'slider'" class="code-oled__slider"><span class="code-oled__thumb" :style="{ left: `${s.value * 100}%` }"></span></span><span
              v-else :class="['k-' + s.kind, s.step === playhead && s.kind !== 'rest' ? 'is-hit' : '', s.step === playhead && s.kind === 'rest' ? 'is-now' : '']">{{ s.text }}</span></template></span>
      </li>
    </ol>
  </figure>
</template>

<style scoped>
.code-oled {
  margin: 0;
  position: relative;
  background: var(--cp-oled-glare), var(--cp-oled);
  color: var(--cp-oled-ink);
  border-radius: var(--cp-radius-oled);
  box-shadow: var(--cp-oled-bevel), var(--cp-oled-bevel-shadow);
  padding: var(--cp-space-3) var(--cp-space-4) var(--cp-space-4);
  font-family: var(--cp-font-mono);
  font-size: 13px;
  line-height: 1.75;
  overflow: hidden;
  min-height: 100%;
}
.code-oled__head {
  display: flex;
  justify-content: space-between;
  gap: var(--cp-space-3);
  font-size: 11px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--cp-oled-dim);
  border-bottom: 1px solid var(--cp-oled-line);
  padding-bottom: var(--cp-space-2);
  margin-bottom: var(--cp-space-2);
}
.code-oled__step { font-variant-numeric: tabular-nums; color: var(--cp-oled-ink); }
.code-oled__lines { list-style: none; margin: 0; padding: 0; overflow-x: auto; }
.code-oled__lines li { display: flex; gap: var(--cp-space-3); white-space: pre; min-height: 1.75em; }
.code-oled__ln { color: var(--cp-oled-dim); min-width: 2ch; text-align: right; user-select: none; }
.k-fn, .k-label { color: var(--cp-oled-ink); }
.k-str { color: var(--cp-green-graphic); }
.k-num { color: var(--cp-orange-graphic); }
.k-fx { color: var(--cp-blue-graphic); }
.k-comment, .k-rest { color: var(--cp-oled-dim); }
.k-tok { color: var(--cp-blue-graphic); }
.k-solo { color: var(--cp-orange-graphic); font-weight: 700; }
.k-mute { color: var(--cp-oled-dim); }
li.is-mute .code-oled__src { opacity: 0.45; }
.is-hit {
  outline: 1.5px solid var(--cp-blue-graphic);
  outline-offset: 1px;
  border-radius: 2px;
  color: var(--cp-oled-ink);
  text-shadow: 0 0 8px var(--cp-blue-graphic);
}
.is-now { outline: 1px dotted var(--cp-oled-dim); outline-offset: 1px; border-radius: 2px; }
.code-oled__slider {
  display: inline-block;
  position: relative;
  width: 44px;
  height: 4px;
  margin: 0 6px 2px 2px;
  vertical-align: middle;
  border-radius: 2px;
  background: var(--cp-oled-line);
}
.code-oled__thumb {
  position: absolute;
  top: 50%;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--cp-blue-graphic);
  transform: translate(-50%, -50%);
  transition: left 80ms linear;
}
@media (prefers-reduced-motion: reduce) {
  .code-oled__thumb { transition: none; }
  .is-hit { text-shadow: none; }
}
</style>
