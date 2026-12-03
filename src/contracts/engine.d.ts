// Narsil contract: the engine as the UI sees it (PLAN.md 3.3, 3.7, 3.8, 5). Frozen at the end of Phase 0.
// The UI never imports Strudel; it only uses this interface. src/engine/mock.js implements it without sound so UI
// packages can start before the real engine is finished.

import type { Printed, Span, VoiceMode } from './tree'

export interface EvalResult { ok: boolean; error?: { message: string; nodeId?: string } }

/** A token sounding now. `span` is in the DISPLAYED text (the engine maps from evaluated text; null-mapped marks
 *  are dropped). `prop` and `offset` locate it inside the node's property for editors such as the sequencer. */
export interface PlayingMark { nodeId: string; span: Span; prop?: string; offset?: number }

export type VoiceStatus = 'off' | 'asking' | 'on' | 'blocked' | 'notfound' | 'error'
export interface VoiceState {
  status: VoiceStatus
  mode: VoiceMode
  headphonesAcknowledged: boolean
  inputId?: string
  outputId?: string
  message?: string // plain-language reason for blocked / notfound / error
}

export interface NotesQuery { steps: (number | null)[]; midi: (number | null)[]; ok: boolean; reason?: string }

export interface Levels { left: number; right: number } // dBFS, -Infinity when silent

export interface AudioDevice { id: string; label: string }

export interface Engine {
  /** Boot on the first user gesture; loads samples from the local mirror. */
  boot(): Promise<void>
  readonly booted: boolean

  // ---- the three speeds (3.7) ----
  /** Structure change: evaluate the printed program. Never starts playback when stopped. */
  evaluate(printed: Printed, isPlaying: boolean): Promise<EvalResult>
  /** Live property change: writes the slider store, no evaluation. Returns false if the slider is unknown. */
  setLive(nodeId: string, prop: string, value: number): boolean
  /** Tempo change: no evaluation. */
  setTempo(bpm: number): void
  /** The text now shown on the OLED after a live reprint (no evaluation), so playing marks map onto it. */
  setDisplay(printed: Printed): void

  // ---- transport ----
  play(): Promise<void>
  stop(): void
  readonly playing: boolean
  /** Run fn about 50 ms before the next cycle boundary (Perform: Next bar, Kill kick, DROP). */
  atNextCycle(fn: () => void): void

  // ---- read-outs, polled from one frame loop ----
  playingMarks(): PlayingMark[]
  /** Fills buf with the master's waveform, trigger-aligned. */
  readScope(buf: Float32Array): void
  levels(): Levels
  /** Playhead per track node id, 0..15 within the bar, -1 when stopped. */
  playheads(): Record<string, number>

  // ---- notes (the piano roll) ----
  /** Which note sounds on each step of a Notes pattern, sampled through Strudel. `src` is the pattern expression
   *  (a quoted mini-notation string, optionally followed by .add("…"), .sub("…") and other value methods); numbers are
   *  degrees of `key`. `steps` holds the degree per step (null for a rest or a note name), `midi` the MIDI note
   *  per step (null for a rest). Works before boot. */
  queryNotes(src: string, opts: { cycles: number; stepsPerBar: number; key: string }): NotesQuery

  // ---- audition (Palette) ----
  /** Play a snippet for one bar on its own, or preview a piece on a track for one bar without changing the tree. */
  audition(printed: Printed, bars?: number): Promise<void>

  // ---- voice (5.3) ----
  enableMic(): Promise<{ ok: boolean; blocked?: boolean; error?: string }>
  inputs(): Promise<AudioDevice[]>
  outputs(): Promise<AudioDevice[]>
  setInput(id: string): Promise<void>
  setOutput(id: string): Promise<boolean> // false when setSinkId is unsupported
  setVoiceMode(mode: VoiceMode): void
  setVoice(prop: 'level' | 'echo' | 'space' | 'lowcut', value: number): void
  voiceLevel(): number // dBFS
  onDevicesChange(cb: () => void): () => void
  /** Stop the microphone and release the device (the browser's mic indicator goes off). */
  disableMic(): void
  /** The one-time headphone warning was confirmed; only then may the monitor be Full. */
  acknowledgeHeadphones(): void
  voiceState(): VoiceState
  onVoiceChange(cb: (state: VoiceState) => void): () => void

  // ---- recording (5.2) ----
  startRecording(): void
  stopRecording(): Promise<Blob> // WebM/Opus (MP4 on Safari)
  readonly recording: boolean
  recordingExtension(): 'webm' | 'ogg' | 'mp4'

  /** Tear down the audio graph, listeners, timers and the mic; queued work never runs after this. */
  dispose(): void
}
