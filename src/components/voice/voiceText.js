// Plain-language words for the Voice panel (PLAN 5.3), kept out of the component so tests can read them.

export const STATUS_WORD = { off: 'Off', asking: 'Asking', on: 'Live', blocked: 'Blocked', notfound: 'No microphone', error: 'Error' }
export const STATUS_LIGHT = { off: 'off', asking: 'info', on: 'on', blocked: 'error', notfound: 'error', error: 'error' }

/** One sentence per state, shown above the controls. */
export const STATUS_TEXT = {
  off: 'The microphone is off. Turn it on to sing through Narsil.',
  asking: 'Waiting for your browser. Choose Allow in the pop-up near the address bar.',
  on: 'The microphone is on. Sing or speak and watch the level.',
  blocked: 'The microphone is blocked for this site. Open the site settings from the lock icon in the address bar, allow the microphone, and reload.',
  notfound: 'No microphone was found. Plug one in or check that no other app is using it, then try again.',
  error: 'The microphone could not be turned on. Try again, or pick another microphone in your system settings.'
}

export const MODES = [
  { value: 'off', label: 'Off' },
  { value: 'wet', label: 'Wet only' },
  { value: 'full', label: 'Full' }
]

export const MODE_TEXT = {
  off: 'You hear nothing of your voice through Narsil. It is still recorded.',
  wet: 'You hear only the echo and the space. Use this with an audio interface that lets you hear yourself directly.',
  full: 'You hear your voice with the echo and the space. Wear headphones.'
}

export const OUTPUT_UNSUPPORTED = 'This browser cannot choose an output device, so Narsil uses the system default.'

export const KNOBS = [
  { name: 'level', label: 'Level', fallback: 1, range: { min: 0, max: 1, step: 0.01 } },
  { name: 'echo', label: 'Echo', fallback: 0.3, range: { min: 0, max: 1, step: 0.01 } },
  { name: 'space', label: 'Space', fallback: 0.4, range: { min: 0, max: 1, step: 0.01 } },
  { name: 'lowcut', label: 'Low cut', fallback: 80, range: { min: 20, max: 300, step: 1, unit: 'Hz' } }
]
