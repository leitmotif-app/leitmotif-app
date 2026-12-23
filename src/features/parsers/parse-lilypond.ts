import type { Bpm, Song, SongMeasure, SongNote, Tracks } from '@/types'
import { KEY_SIGNATURE } from '../theory/key-signature'

const LILY_STEP_SEMITONE: Record<string, number> = {
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 11,
}

const LILY_STEP_INDEX: Record<string, number> = {
  c: 0,
  d: 1,
  e: 2,
  f: 3,
  g: 4,
  a: 5,
  b: 6,
}

const LILY_KEY_MAP: Record<string, KEY_SIGNATURE> = {
  'c:major': 'C',
  'a:minor': 'C',
  'g:major': 'G',
  'e:minor': 'G',
  'd:major': 'D',
  'b:minor': 'D',
  'a:major': 'A',
  'fis:minor': 'A',
  'e:major': 'E',
  'cis:minor': 'E',
  'b:major': 'B',
  'gis:minor': 'B',
  'fis:major': 'F#',
  'dis:minor': 'F#',
  'cis:major': 'C#',
  'ais:minor': 'C#',
  'f:major': 'F',
  'd:minor': 'F',
  'bes:major': 'Bb',
  'g:minor': 'Bb',
  'es:major': 'Eb',
  'ees:major': 'Eb',
  'c:minor': 'Eb',
  'as:major': 'Ab',
  'aes:major': 'Ab',
  'f:minor': 'Ab',
  'des:major': 'Db',
  'bes:minor': 'Db',
  'ges:major': 'Gb',
  'es:minor': 'Gb',
  'ees:minor': 'Gb',
  'ces:major': 'Cb',
  'as:minor': 'Cb',
  'aes:minor': 'Cb',
}

function parseLilyPitch(
  pitchToken: string,
  relativeRef: { step: string; octave: number } | null,
): { midi: number; step: string; octave: number } | null {
  const m = pitchToken.match(/^([a-g])(isis|eses|is|es|s|f)?([',]*)$/)
  if (!m) return null
  const step = m[1]
  const acc = m[2] ?? ''
  const octMarks = m[3] ?? ''

  let alter = 0
  if (acc === 'isis') alter = 2
  else if (acc === 'is' || acc === 's') alter = 1
  else if (acc === 'eses') alter = -2
  else if (acc === 'es' || acc === 'f') alter = -1

  let octave = 3 // LilyPond absolute 'c' without marks is C3
  if (relativeRef) {
    const prevIdx = LILY_STEP_INDEX[relativeRef.step]
    const currIdx = LILY_STEP_INDEX[step]
    const diff = currIdx - prevIdx
    octave = relativeRef.octave
    if (diff > 3) octave--
    else if (diff < -3) octave++
  }

  for (const ch of octMarks) {
    if (ch === "'") octave++
    else if (ch === ',') octave--
  }

  const midi = Math.max(0, Math.min(127, (octave + 1) * 12 + LILY_STEP_SEMITONE[step] + alter))
  return { midi, step, octave }
}

function durationToBeats(durNum: number, dots: number): number {
  let base = 4 / durNum
  let add = base / 2
  for (let i = 0; i < dots; i++) {
    base += add
    add /= 2
  }
  return base
}

function extractBraceBlock(src: string, openBraceIdx: number): { content: string; endIdx: number } {
  let depth = 0
  for (let i = openBraceIdx; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') {
      depth--
      if (depth === 0) {
        return { content: src.slice(openBraceIdx + 1, i), endIdx: i }
      }
    }
  }
  return { content: src.slice(openBraceIdx + 1), endIdx: src.length - 1 }
}

/**
 * Lightweight native LilyPond (.ly) parser for standard piano scores.
 * Supports \time, \key, \tempo, \relative, chords <...>, durations/dots, rests, ties, and dual-staff blocks.
 */
export default function parseLilyPond(rawSource: string): Song {
  // Strip % line comments and %{ ... %} block comments
  const cleaned = rawSource.replace(/%\{[\s\S]*?%\}/g, ' ').replace(/%[^\n]*/g, ' ')

  let timeSig = { numerator: 4, denominator: 4 }
  let bpm = 120
  let keySignature: KEY_SIGNATURE = 'C'

  const timeMatch = cleaned.match(/\\time\s+(\d+)\s*\/\s*(\d+)/)
  if (timeMatch) {
    timeSig = { numerator: Number(timeMatch[1]), denominator: Number(timeMatch[2]) }
  }

  const tempoMatch = cleaned.match(/\\tempo\s+(?:(?:"[^"]*"\s*)?)(\d+)(\.*)\s*=\s*(\d+)/)
  if (tempoMatch) {
    const refBeats = durationToBeats(Number(tempoMatch[1]), tempoMatch[2].length)
    bpm = Number(tempoMatch[3]) * refBeats
  }

  const keyMatch = cleaned.match(/\\key\s+([a-g](?:is|es|s|f)?)\s+\\(major|minor)/)
  if (keyMatch) {
    keySignature = LILY_KEY_MAP[`${keyMatch[1]}:${keyMatch[2]}`] ?? 'C'
  }

  // Extract staff music blocks: look for \relative ... { ... } or \new Staff ... { ... }
  type StaffChunk = {
    name: string
    content: string
    relativeRef: { step: string; octave: number } | null
  }
  const chunks: StaffChunk[] = []

  const relRegex = /\\relative(?:\s+([a-g][',]*))?\s*\{/g
  let relMatch: RegExpExecArray | null
  while ((relMatch = relRegex.exec(cleaned)) !== null) {
    const openIdx = relMatch.index + relMatch[0].length - 1
    const { content, endIdx } = extractBraceBlock(cleaned, openIdx)
    const refPitch = relMatch[1] ? parseLilyPitch(relMatch[1], null) : { step: 'c', octave: 4 }
    chunks.push({
      name: chunks.length === 0 ? 'Right Hand' : 'Left Hand',
      content,
      relativeRef: refPitch
        ? { step: refPitch.step, octave: refPitch.octave }
        : { step: 'c', octave: 4 },
    })
    relRegex.lastIndex = endIdx + 1
  }

  // Fallback if no \relative block found: look for top-level { ... } music block
  if (chunks.length === 0) {
    const firstBrace = cleaned.indexOf('{')
    if (firstBrace >= 0) {
      const { content } = extractBraceBlock(cleaned, firstBrace)
      chunks.push({ name: 'Piano', content, relativeRef: null })
    }
  }

  const secondsPerBeat = 60 / Math.max(20, bpm)
  const beatsPerMeasure = (timeSig.numerator * 4) / timeSig.denominator
  const tracks: Tracks = {}
  const notes: SongNote[] = []
  let maxBeats = 0

  chunks.forEach((chunk, trackIdx) => {
    tracks[trackIdx] = {
      name: chunk.name,
      instrument: 'acoustic_grand_piano',
      program: 0,
    }

    // Remove LilyPond commands like \clef treble, \key ..., \time ..., \stemUp, etc.
    const body = chunk.content
      .replace(/\\(?:clef|key|time|tempo)\s+[^\n\\{}]+/g, ' ')
      .replace(/\\[a-zA-Z]+/g, ' ')

    let cursorBeat = 0
    let stickyDur = 4
    let stickyDots = 0
    let relRef = chunk.relativeRef ? { ...chunk.relativeRef } : null
    const openTies = new Map<number, SongNote>()
    let lastNotes: SongNote[] = []

    const tokenRegex =
      /(<[^>]+>)(\d*)(\.*)|([a-g](?:isis|eses|is|es|s|f)?[',]*)(\d*)(\.*)|([rRs])(\d*)(\.*)|(~)/g
    let m: RegExpExecArray | null

    while ((m = tokenRegex.exec(body)) !== null) {
      const [
        ,
        chordRaw,
        chordDur,
        chordDots,
        noteRaw,
        noteDur,
        noteDots,
        restRaw,
        restDur,
        restDots,
        tieRaw,
      ] = m

      if (tieRaw) {
        for (const n of lastNotes) {
          openTies.set(n.midiNote, n)
        }
        continue
      }

      if (restRaw) {
        if (restDur) {
          stickyDur = Number(restDur) || stickyDur
          stickyDots = (restDots ?? '').length
        }
        const beats = restRaw === 'R' ? beatsPerMeasure : durationToBeats(stickyDur, stickyDots)
        cursorBeat += beats
        lastNotes = []
        continue
      }

      if (chordRaw) {
        if (chordDur) {
          stickyDur = Number(chordDur) || stickyDur
          stickyDots = (chordDots ?? '').length
        }
        const beats = durationToBeats(stickyDur, stickyDots)
        const startSec = cursorBeat * secondsPerBeat
        const durSec = Math.max(0.02, beats * secondsPerBeat)
        const measureNum = Math.floor(cursorBeat / beatsPerMeasure + 1e-4) + 1

        const innerNotes = chordRaw.slice(1, -1).trim().split(/\s+/).filter(Boolean)
        const emitted: SongNote[] = []
        let chordRel = relRef ? { ...relRef } : null
        let firstChordPitch: { step: string; octave: number } | null = null

        for (const pTok of innerNotes) {
          const parsed = parseLilyPitch(pTok, chordRel)
          if (!parsed) continue
          if (!firstChordPitch) {
            firstChordPitch = { step: parsed.step, octave: parsed.octave }
          }
          if (chordRel) {
            chordRel = { step: parsed.step, octave: parsed.octave }
          }

          if (openTies.has(parsed.midi)) {
            const tied = openTies.get(parsed.midi)!
            tied.duration += durSec
            openTies.delete(parsed.midi)
            emitted.push(tied)
          } else {
            const sn: SongNote = {
              type: 'note',
              midiNote: parsed.midi,
              track: trackIdx,
              time: startSec,
              duration: durSec,
              velocity: 80,
              measure: measureNum,
            }
            notes.push(sn)
            emitted.push(sn)
          }
        }

        if (relRef && firstChordPitch) {
          relRef = firstChordPitch
        }
        cursorBeat += beats
        lastNotes = emitted
        continue
      }

      if (noteRaw) {
        const parsed = parseLilyPitch(noteRaw, relRef)
        if (!parsed) continue
        if (relRef) {
          relRef = { step: parsed.step, octave: parsed.octave }
        }
        if (noteDur) {
          stickyDur = Number(noteDur) || stickyDur
          stickyDots = (noteDots ?? '').length
        }
        const beats = durationToBeats(stickyDur, stickyDots)
        const startSec = cursorBeat * secondsPerBeat
        const durSec = Math.max(0.02, beats * secondsPerBeat)
        const measureNum = Math.floor(cursorBeat / beatsPerMeasure + 1e-4) + 1

        if (openTies.has(parsed.midi)) {
          const tied = openTies.get(parsed.midi)!
          tied.duration += durSec
          openTies.delete(parsed.midi)
          lastNotes = [tied]
        } else {
          const sn: SongNote = {
            type: 'note',
            midiNote: parsed.midi,
            track: trackIdx,
            time: startSec,
            duration: durSec,
            velocity: 80,
            measure: measureNum,
          }
          notes.push(sn)
          lastNotes = [sn]
        }
        cursorBeat += beats
      }
    }

    maxBeats = Math.max(maxBeats, cursorBeat)
  })

  notes.sort((a, b) => a.time - b.time)
  const measureCount = Math.max(1, Math.ceil(maxBeats / beatsPerMeasure - 1e-4))
  const measureDurationSec = beatsPerMeasure * secondsPerBeat
  const measures: SongMeasure[] = []
  for (let i = 0; i < measureCount; i++) {
    measures.push({
      type: 'measure',
      number: i + 1,
      time: i * measureDurationSec,
      duration: measureDurationSec,
    })
  }

  const ppq = 480
  const bpms: Bpm[] = [{ time: 0, bpm }]
  const duration =
    notes.length > 0
      ? Math.max(...notes.map((n) => n.time + n.duration))
      : measureCount * measureDurationSec

  return {
    duration,
    measures,
    notes,
    tracks,
    bpms,
    timeSignature: timeSig,
    timeSignatures: [{ time: 0, ...timeSig }],
    keySignature,
    items: [...measures, ...notes].sort((a, b) => a.time - b.time),
    ppq,
    secondsToTicks: (seconds) => (seconds / secondsPerBeat) * ppq,
    ticksToSeconds: (ticks) => (ticks / ppq) * secondsPerBeat,
  }
}
