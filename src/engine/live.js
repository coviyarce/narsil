// Live slider store. Narsil's own copy of the few lines @strudel/codemirror uses for slider(), so the app does
// not pull in CodeMirror. The transpiler turns slider(v, min, max) into sliderWithID('slider_<offset>', v, min, max);
// the pattern reads sliderValues[id] at query time, so writing a value changes the sound with no evaluation.
import { pure, ref } from '@strudel/core'

export const sliderValues = {}

export const sliderWithID = (id, value) => {
  sliderValues[id] = value
  return ref(() => sliderValues[id])
}

export const slider = (value) => pure(value)

// Set a live value. Returns false when the id is unknown (the code was re-evaluated and the slider moved).
export function setLive(id, value) {
  if (!(id in sliderValues)) return false
  sliderValues[id] = value
  return true
}
