import type { Bpm, Song, SongMeasure, SongNote, Tracks } from '@/types'
import { getKeyDetails, KEY_SIGNATURE } from '../theory/key-signature'

const STEP_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}

const KEY_ALIAS_MAP: Record<string, KEY_SIGNATURE> = {
  C: 'C',
  AM: 'C',
  G: 'G',
  EM: 'G',
  D: 'D',
  BM: 'D',
  A: 'A',
  'F#M': 'A',
  E: 'E',
  'C#M': 'E',
  B: 'B',
  'G#M': 'B',
  'F#': 'F#',
  'D#M': 'F#',
  'C#': 'C#',
  'A#M': 'C#',
  F: 'F',
  DM: 'F',
  BB: 'Bb',
  GM: 'Bb',
  EB: 'Eb',
  CM: 'Eb',
  AB: 'Ab',
  FM: 'Ab',
  DB: 'Db',
  BBM: 'Db',
  GB: 'Gb',
  EBM: 'Gb',
  CB: 'Cb',
  ABM: 'Cb',
}

function parseAbcKey(raw: string): KEY_SIGNATURE {
  const token = raw.trim().split(/\s+/)[0] ?? 'C'
  const normalized = token
    .replace(/maj(or)?$/i, '')
    .replace(/min(or)?$/i, 'm')
    .toUpperCase()
  return KEY_ALIAS_MAP[normalized] ?? 'C'
}

function parseFraction(raw: string, fallbackNum: number, fallbackDen: number): [number, number] {
  const clean = raw.trim()
  if (clean === 'C') return [4, 4]
  if (clean === 'C|') return [2, 2]
  const m = clean.match(/^(\d+)\s*\/\s*(\d+)$/)
  if (m) {
    return [Number(m[1]), Number(m[2])]
  }
  return [fallbackNum, fallbackDen]
}

function parseDurationMultiplier(str: string): number {
  if (!str) return 1
  if (str.includes('/')) {
    const [numStr, denStr] = str.split('/')
    const num = numStr ? Number(numStr) : 1
    // In ABC, "/" means /2, "//" means /4
    if (!denStr) {
      const slashes = (str.match(/\//g) ?? []).length
      return num / Math.pow(2, slashes)
    }
    const den = Number(denStr) || 2
    return num / den
  }
  return Number(str) || 1
}

export default function parseAbc(text: string): Song {
  const lines = text.replace(/\r\n/g, '\n').split('\n')

  let timeSig = { numerator: 4, denominator: 4 }
  let unitLengthBeats = 0.5 // default L:1/8 = 0.5 quarter notes
  let hasExplicitUnitLen = false
  let bpm = 120
  let keySignature: KEY_SIGNATURE = 'C'

  const voiceBodies = new Map<string, string[]>()
  let currentVoice = '1'
  voiceBodies.set(currentVoice, [])

  for (const rawLine of lines) {
    // Strip inline % comments
    const commentIdx = rawLine.indexOf('%')
    const line = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim()
    if (!line) continue

    const headerMatch = line.match(/^([A-Za-z]):\s*(.*)$/)
    if (headerMatch) {
      const field = headerMatch[1]
      const value = headerMatch[2].trim()
      if (field === 'M') {
        const [num, den] = parseFraction(value, 4, 4)
        timeSig = { numerator: num, denominator: den }
        if (!hasExplicitUnitLen) {
          unitLengthBeats = num / den < 0.75 ? 0.25 : 0.5
        }
      } else if (field === 'L') {
        const [num, den] = parseFraction(value, 1, 8)
        unitLengthBeats = (num / den) * 4
        hasExplicitUnitLen = true
      } else if (field === 'Q') {
        const eqMatch = value.match(/(?:(\d+)\s*\/\s*(\d+)\s*=\s*)?(\d+)/)
        if (eqMatch) {
          const refBeats =
            eqMatch[1] && eqMatch[2] ? (Number(eqMatch[1]) / Number(eqMatch[2])) * 4 : 1
          bpm = Number(eqMatch[3]) * refBeats
        }
      } else if (field === 'K') {
        keySignature = parseAbcKey(value)
      } else if (field === 'V') {
        const voiceId = value.split(/\s+/)[0] || '1'
        currentVoice = voiceId
        if (!voiceBodies.has(currentVoice)) {
          voiceBodies.set(currentVoice, [])
        }
      }
      continue
    }

    voiceBodies.get(currentVoice)!.push(line)
  }

  // Filter out empty voices
  const activeVoices = Array.from(voiceBodies.entries()).filter(
    ([, bodyLines]) => bodyLines.join(' ').trim().length > 0,
  )
  if (activeVoices.length === 0) {
    activeVoices.push(['1', []])
  }

  const keyDetails = getKeyDetails(keySignature)
  const keyDefaultAlter: Record<string, number> = {}
  for (const n of keyDetails.notes) {
    keyDefaultAlter[n] = keyDetails.type === 'flat' ? -1 : 1
  }

  const secondsPerBeat = 60 / Math.max(20, bpm)
  const beatsPerMeasure = (timeSig.numerator * 4) / timeSig.denominator
  const tracks: Tracks = {}
  const notes: SongNote[] = []
  let maxBeats = 0

  activeVoices.forEach(([voiceId, bodyLines], trackIdx) => {
    tracks[trackIdx] = {
      name:
        activeVoices.length === 2
          ? trackIdx === 0
            ? 'Right Hand'
            : 'Left Hand'
          : `Voice ${voiceId}`,
      instrument: 'acoustic_grand_piano',
      program: 0,
    }

    const body = bodyLines.join(' ')
    let cursorBeat = 0
    let measureAccidental = new Map<string, number>()
    const openTies = new Map<number, SongNote>()

    // Tokenize chords [...], notes/rests, barlines |, ties -
    const tokenRegex =
      /(\[[^\]]+\]\d*(?:\/\d*)?)|(\^{1,2}|_{1,2}|=)?([A-Ga-g])([,']*)(\d*(?:\/\d*)?)|([zZxX])(\d*(?:\/\d*)?)|(\|[:|\]]?)|(-)/g
    let match: RegExpExecArray | null

    const parseSinglePitch = (
      accStr: string | undefined,
      letter: string,
      octaveStr: string,
    ): number => {
      const isLower = letter === letter.toLowerCase()
      const step = letter.toUpperCase()
      let octave = isLower ? 5 : 4
      for (const ch of octaveStr) {
        if (ch === "'") octave++
        else if (ch === ',') octave--
      }

      const key = `${step}${octave}`
      let alter: number
      if (accStr) {
        if (accStr === '^^') alter = 2
        else if (accStr === '^') alter = 1
        else if (accStr === '__') alter = -2
        else if (accStr === '_') alter = -1
        else alter = 0
        measureAccidental.set(key, alter)
      } else if (measureAccidental.has(key)) {
        alter = measureAccidental.get(key)!
      } else {
        alter = keyDefaultAlter[step] ?? 0
      }

      return Math.max(0, Math.min(127, (octave + 1) * 12 + (STEP_SEMITONE[step] ?? 0) + alter))
    }

    let lastEmittedNotes: SongNote[] = []

    while ((match = tokenRegex.exec(body)) !== null) {
      const [
        ,
        chordToken,
        accStr,
        noteLetter,
        octaveStr,
        durStr,
        restLetter,
        restDurStr,
        barToken,
        tieToken,
      ] = match

      if (barToken) {
        measureAccidental.clear()
        continue
      }

      if (tieToken) {
        for (const n of lastEmittedNotes) {
          openTies.set(n.midiNote, n)
        }
        continue
      }

      if (restLetter) {
        const mult = parseDurationMultiplier(restDurStr ?? '')
        const restBeats = restLetter === 'Z' ? beatsPerMeasure * mult : unitLengthBeats * mult
        cursorBeat += restBeats
        lastEmittedNotes = []
        continue
      }

      if (chordToken) {
        const chordMatch = chordToken.match(/^\[([^\]]+)\](\d*(?:\/\d*)?)$/)
        if (!chordMatch) continue
        const inner = chordMatch[1]
        const outerMult = parseDurationMultiplier(chordMatch[2] ?? '')
        const noteRegex = /(\^{1,2}|_{1,2}|=)?([A-Ga-g])([,']*)(\d*(?:\/\d*)?)/g
        let innerMatch: RegExpExecArray | null
        let chordBeats = unitLengthBeats * outerMult
        const emitted: SongNote[] = []

        while ((innerMatch = noteRegex.exec(inner)) !== null) {
          const midiNote = parseSinglePitch(innerMatch[1], innerMatch[2], innerMatch[3] ?? '')
          const innerMult = parseDurationMultiplier(innerMatch[4] ?? '')
          chordBeats = unitLengthBeats * innerMult * outerMult
          const startSec = cursorBeat * secondsPerBeat
          const durSec = Math.max(0.02, chordBeats * secondsPerBeat)
          const measureNum = Math.floor(cursorBeat / beatsPerMeasure + 1e-4) + 1

          if (openTies.has(midiNote)) {
            const tied = openTies.get(midiNote)!
            tied.duration += durSec
            openTies.delete(midiNote)
            emitted.push(tied)
          } else {
            const sn: SongNote = {
              type: 'note',
              midiNote,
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

        cursorBeat += chordBeats
        lastEmittedNotes = emitted
        continue
      }

      if (noteLetter) {
        const midiNote = parseSinglePitch(accStr, noteLetter, octaveStr ?? '')
        const mult = parseDurationMultiplier(durStr ?? '')
        const noteBeats = unitLengthBeats * mult
        const startSec = cursorBeat * secondsPerBeat
        const durSec = Math.max(0.02, noteBeats * secondsPerBeat)
        const measureNum = Math.floor(cursorBeat / beatsPerMeasure + 1e-4) + 1

        if (openTies.has(midiNote)) {
          const tied = openTies.get(midiNote)!
          tied.duration += durSec
          openTies.delete(midiNote)
          lastEmittedNotes = [tied]
        } else {
          const sn: SongNote = {
            type: 'note',
            midiNote,
            track: trackIdx,
            time: startSec,
            duration: durSec,
            velocity: 80,
            measure: measureNum,
          }
          notes.push(sn)
          lastEmittedNotes = [sn]
        }

        cursorBeat += noteBeats
      }
    }

    maxBeats = Math.max(maxBeats, cursorBeat)
  })

  notes.sort((a, b) => a.time - b.time)

  const measureCount = Math.max(1, Math.ceil(maxBeats / beatsPerMeasure - 1e-4))
  const measures: SongMeasure[] = []
  const measureDurationSec = beatsPerMeasure * secondsPerBeat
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
