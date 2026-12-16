import { InstrumentName } from '@/features/synth'
import { KEY_SIGNATURE, NOTE_LABELS } from './features/theory'

export type DifficultyLabel =
  | 'Easiest'
  | 'Easier'
  | 'Easy'
  | 'Medium'
  | 'Hard'
  | 'Hardest'
  // "-" stands for Unknown
  | '-'

export type SongSource = 'local' | 'builtin' | 'generated' | 'base64' | 'recording'
export type SongMetadata = {
  id: string
  file: string
  title: string
  difficulty: number
  duration: number
  source: SongSource
  url?: string
  license?: string
  handle?: FileSystemFileHandle
  lastModified?: number
  fileSize?: number
}

export interface Size {
  width: number
  height: number
}

export interface Pitch {
  step: string
  octave: number
  alter: number
}

export interface SongNote {
  type: 'note'
  midiNote: number
  track: number
  time: number
  duration: number
  velocity?: number
  measure: number
  sourceIndex?: number
  finger?: 1 | 2 | 3 | 4 | 5
}

export interface Bpm {
  time: number
  bpm: number
}

export interface Tracks {
  [id: string]: Track
}

export interface Track {
  instrument?: string
  name?: string
  program?: number
}

export type SongMeasure = {
  type: 'measure'
  time: number
  duration: number
  number: number
}

export type SustainEvent = {
  time: number
  value: boolean
  track: number
}

export type DynamicMarking = 'ppp' | 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff' | 'fff'

export type Song = {
  tracks: Tracks
  duration: number
  measures: Array<SongMeasure>
  notes: Array<SongNote>
  sustainEvents?: Array<SustainEvent>
  dynamicMarkings?: Array<{ measure: number; dynamic: DynamicMarking }>
  bpms: Array<Bpm>
  timeSignature?: { numerator: number; denominator: number }
  timeSignatures?: Array<{ time: number; numerator: number; denominator: number }>
  keySignature?: KEY_SIGNATURE
  items: Array<SongNote | SongMeasure>
  ppq: number
  secondsToTicks: (seconds: number) => number
  ticksToSeconds: (seconds: number) => number
}

export type Clef = 'bass' | 'treble'
export type VisualizationMode = 'falling-notes' | 'sheet' | 'score'
export type ScoreCursorMode = 'continuous' | 'snap'
export type ScoreMeasureNumbersMode = 'every' | 'every-4th' | 'every-8th' | 'system-starts' | 'none'
export type PianoStyle = 'studio' | 'classic' | 'minimal' | 'midnight'
export type PianoRollPaletteId =
  | 'sky-amber'
  | 'violet-amber'
  | 'emerald-coral'
  | 'crimson-cyan'
  | 'monochrome'
  | 'custom'
export type PianoRollOptions = {
  pianoStyle: PianoStyle
  colorPreset: PianoRollPaletteId
  customColors?: {
    right: string
    left: string
  }
}
export type ScoreOptions = {
  cursor: ScoreCursorMode
  measureNumbers: ScoreMeasureNumbersMode
  emphasizeSoundingNotes: boolean
  darkScore?: boolean
}
export type PracticeOptions = {
  enabled: boolean
  showFloatingStats: boolean
  toastAfterBar: boolean
  toastAfterRun: boolean
}
export type Hand = 'both' | 'left' | 'right' | 'none'
export type SongConfig = {
  left: boolean
  right: boolean
  waiting: boolean
  countdownEnabled: boolean
  transpose: number
  loop: {
    enabled: boolean
    range: { start: number; end: number }
  }
  metronome: {
    enabled: boolean
    volume: number
    speed: number
    emphasizeFirst: boolean
  }
  visualization: VisualizationMode
  scoreOptions?: ScoreOptions
  pianoRollOptions?: PianoRollOptions
  practiceOptions?: PracticeOptions
  noteLabels: NOTE_LABELS
  coloredNotes: boolean
  skipMissedNotes: boolean
  keySignature?: KEY_SIGNATURE
  tracks: {
    [trackId: number]: TrackSetting
  }
}

export type TrackSetting = {
  track: Track
  hand: 'left' | 'right' | 'none'
  sound: boolean
  instrument: InstrumentName
}

export type MidiStateEvent = {
  type: 'down' | 'up' | 'sustain'
  note: number
  time: number
  velocity?: number
  sustain?: boolean
}

export type HandSettings = {
  [trackId: string]: {
    hand: Hand | 'none'
  }
}
