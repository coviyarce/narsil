// THROWAWAY (Phase 0 spike): a hard-coded node tree of the trance program from PLAN.md 3.6. The real tree, with
// the manifest-driven palette, is P5's job. Shapes here are only as rich as the spike needs.
//
// prop.kind: 'pattern' (double-quoted mini-notation, highlighted when played), 'name' (single-quoted),
// 'num' (a number). A prop with `live` prints as slider(value, min, max) and moves with no evaluation.
// A prop with `head` prints as the call that starts the chain (n("..."), s("...")); `inside` is text inserted
// right after the string, inside the parentheses (a transform such as .sub(7)).

const num = (name, value, extra = {}) => ({ name, kind: 'num', value, ...extra })
const word = (name, value, extra = {}) => ({ name, kind: 'name', value, ...extra })
const pattern = (name, value, extra = {}) => ({ name, kind: 'pattern', value, ...extra })

export const echoModule = (id, delaytime, feedback = 0.4) => ({
  id,
  type: 'Echo',
  props: [num('delay', 0.4), num('delaytime', delaytime), num('delayfeedback', feedback)]
})

export function makeProgram() {
  return {
    tempo: 140,
    tracks: [
      {
        id: 'acid',
        label: 'acid',
        orbit: 1,
        modules: [
          {
            id: 'acid.notes',
            type: 'Notes',
            props: [pattern('n', '<0 4 0 9 7>*16', { head: true, inside: '.sub(7)' }), word('scale', 'g2:minor')]
          },
          { id: 'acid.synth', type: 'Synth', props: [word('s', 'supersaw')] },
          {
            id: 'acid.filter',
            type: 'Filter',
            props: [num('lpf', 300), num('lpq', 8), num('lpenv', 4, { live: { min: 0, max: 9 } }), num('lpdecay', 0.12)]
          },
          echoModule('acid.echo', 0.1875),
          { id: 'acid.mixer', type: 'Mixer', props: [num('gain', 0.5), num('orbit', 1)] }
        ]
      },
      {
        id: 'kick',
        label: 'kick',
        orbit: 2,
        modules: [
          {
            id: 'kick.drum',
            type: 'Drum',
            props: [pattern('s', 'sine*4', { head: true }), word('note', 'g1'), num('decay', 0.22), num('sustain', 0)]
          },
          { id: 'kick.mixer', type: 'Mixer', props: [num('gain', 1.2), num('orbit', 2)] }
        ]
      },
      {
        id: 'hats',
        label: 'hats',
        orbit: 3,
        modules: [
          {
            id: 'hats.drum',
            type: 'Drum',
            props: [pattern('s', 'white*8', { head: true }), num('hpf', 8000), num('decay', 0.04), num('sustain', 0)]
          },
          echoModule('hats.echo', 0.25, 0.5),
          { id: 'hats.mixer', type: 'Mixer', props: [num('gain', 0.35), num('orbit', 3)] }
        ]
      }
    ]
  }
}

// The gated-voice experiment track (PLAN.md 5.4): the microphone as a Strudel sound, gated by a pattern.
export const voxTrack = () => ({
  id: 'vox',
  label: 'vox',
  orbit: 4,
  modules: [
    { id: 'vox.gate', type: 'Gated voice', props: [pattern('s', 'mic*8', { head: true }), pattern('gain', '1 0 1 1 0 1 0 1')] },
    { id: 'vox.mixer', type: 'Mixer', props: [num('orbit', 4)] }
  ]
})
