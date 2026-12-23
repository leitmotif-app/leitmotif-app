import type {
  Bpm,
  DynamicMarking,
  Song,
  SongMeasure,
  SongNote,
  SustainEvent,
  Tracks,
} from '@/types'
import { getKeySignatureFromMidi, KEY_SIGNATURE } from '../theory/key-signature'

const STEP_TO_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}

function pitchToMidi(step: string, octave: number, alter: number): number {
  const pc = STEP_TO_SEMITONE[step.toUpperCase()] ?? 0
  return Math.max(0, Math.min(127, (octave + 1) * 12 + pc + alter))
}

function getDirectChildText(el: Element, tag: string): string | null {
  for (const child of Array.from(el.children)) {
    if (child.tagName === tag) {
      return child.textContent?.trim() ?? null
    }
  }
  return null
}

function getDirectChild(el: Element, tag: string): Element | null {
  for (const child of Array.from(el.children)) {
    if (child.tagName === tag) {
      return child
    }
  }
  return null
}

function getDirectChildren(el: Element, tag: string): Element[] {
  return Array.from(el.children).filter((child) => child.tagName === tag)
}

/**
 * Extract the primary MusicXML string from a compressed .mxl (ZIP) archive.
 * Supports stored (method 0) and deflate (method 8 via DecompressionStream).
 */
export async function extractMxlToXmlString(bytes: Uint8Array): Promise<string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder('utf-8')
  const files = new Map<string, Uint8Array>()

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid .mxl archive: missing ZIP end-of-central-directory')
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true)
  let cdOffset = view.getUint32(eocdOffset + 16, true)

  for (let i = 0; i < cdEntries; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break
    const compression = view.getUint16(cdOffset + 10, true)
    const compSize = view.getUint32(cdOffset + 20, true)
    const nameLen = view.getUint16(cdOffset + 28, true)
    const extraLen = view.getUint16(cdOffset + 30, true)
    const commentLen = view.getUint16(cdOffset + 32, true)
    const localHeaderOffset = view.getUint32(cdOffset + 42, true)

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen))
    cdOffset += 46 + nameLen + extraLen + commentLen

    if (name.endsWith('/')) continue
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue

    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const compressed = bytes.subarray(dataStart, dataStart + compSize)

    if (compression === 0) {
      files.set(name, compressed)
    } else if (compression === 8 && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw')
      const writer = ds.writable.getWriter()
      writer.write(new Uint8Array(compressed))
      writer.close()
      const decompressedBuf = await new Response(ds.readable).arrayBuffer()
      files.set(name, new Uint8Array(decompressedBuf))
    }
  }

  // Check META-INF/container.xml for rootfile full-path
  const containerBytes = files.get('META-INF/container.xml')
  if (containerBytes) {
    const containerXml = decoder.decode(containerBytes)
    const match = containerXml.match(/full-path=["']([^"']+)["']/)
    if (match && files.has(match[1])) {
      return decoder.decode(files.get(match[1])!)
    }
  }

  // Fallback: first .musicxml or .xml file outside META-INF
  for (const [name, data] of files.entries()) {
    if (!name.startsWith('META-INF/') && (name.endsWith('.musicxml') || name.endsWith('.xml'))) {
      return decoder.decode(data)
    }
  }

  throw new Error('No MusicXML document found inside .mxl archive')
}

const DYNAMIC_VELOCITY: Record<string, number> = {
  ppp: 22,
  pp: 36,
  p: 50,
  mp: 66,
  mf: 82,
  f: 98,
  ff: 112,
  fff: 124,
}

export default function parseMusicXml(txt: string): Song {
  const parser = new DOMParser()
  const xml = parser.parseFromString(txt, 'application/xml')
  const parts = Array.from(xml.getElementsByTagName('part'))

  const ppq = 480
  const bpms: Bpm[] = []
  const timeSignatures: Array<{ time: number; numerator: number; denominator: number }> = []
  const notes: SongNote[] = []
  const sustainEvents: SustainEvent[] = []
  const dynamicMarkings: Array<{ measure: number; dynamic: DynamicMarking }> = []
  const measures: SongMeasure[] = []
  const tracks: Tracks = {}

  let keySignature: KEY_SIGNATURE | undefined
  let primaryTimeSig = { numerator: 4, denominator: 4 }

  // Build tempo map from first pass across all parts (in quarter-note beat positions)
  type TempoPoint = { beat: number; bpm: number }
  const tempoPoints: TempoPoint[] = []

  // First pass: collect global measure timeline, time signatures, key signature, and tempos from part 0
  const measureBeatStarts: number[] = []
  const measureBeatDurations: number[] = []

  if (parts.length > 0) {
    let divisions = 1
    let currTs = { numerator: 4, denominator: 4 }
    let currBeat = 0

    const firstPartMeasures = getDirectChildren(parts[0], 'measure')
    for (let mIdx = 0; mIdx < firstPartMeasures.length; mIdx++) {
      const mEl = firstPartMeasures[mIdx]
      const attrs = getDirectChild(mEl, 'attributes')
      if (attrs) {
        const divText = getDirectChildText(attrs, 'divisions')
        if (divText && Number(divText) > 0) {
          divisions = Number(divText)
        }
        const keyEl = getDirectChild(attrs, 'key')
        if (keyEl && !keySignature) {
          const fifthsText = getDirectChildText(keyEl, 'fifths')
          if (fifthsText !== null) {
            keySignature = getKeySignatureFromMidi(Number(fifthsText), 0)
          }
        }
        const timeEl = getDirectChild(attrs, 'time')
        if (timeEl) {
          const num = Number(getDirectChildText(timeEl, 'beats') ?? 4)
          const den = Number(getDirectChildText(timeEl, 'beat-type') ?? 4)
          if (num > 0 && den > 0) {
            currTs = { numerator: num, denominator: den }
            if (mIdx === 0) primaryTimeSig = currTs
            timeSignatures.push({ time: currBeat, numerator: num, denominator: den })
          }
        }
      }

      // Check for tempo directions in this measure
      for (const dirEl of getDirectChildren(mEl, 'direction')) {
        const soundEl = getDirectChild(dirEl, 'sound')
        const tempoAttr = soundEl?.getAttribute('tempo')
        if (tempoAttr && Number(tempoAttr) > 0) {
          tempoPoints.push({ beat: currBeat, bpm: Number(tempoAttr) })
        }
      }
      for (const soundEl of getDirectChildren(mEl, 'sound')) {
        const tempoAttr = soundEl.getAttribute('tempo')
        if (tempoAttr && Number(tempoAttr) > 0) {
          tempoPoints.push({ beat: currBeat, bpm: Number(tempoAttr) })
        }
      }

      const measureBeats = (currTs.numerator * 4) / currTs.denominator
      measureBeatStarts.push(currBeat)
      measureBeatDurations.push(measureBeats)
      currBeat += measureBeats
    }
  }

  if (tempoPoints.length === 0) {
    tempoPoints.push({ beat: 0, bpm: 120 })
  }
  tempoPoints.sort((a, b) => a.beat - b.beat)

  // Helper: convert quarter-note beats -> seconds using tempoPoints
  const beatToSeconds = (beat: number): number => {
    let sec = 0
    let prevBeat = 0
    let currBpm = tempoPoints[0].bpm
    for (let i = 0; i < tempoPoints.length; i++) {
      const tp = tempoPoints[i]
      if (tp.beat >= beat) break
      if (tp.beat > prevBeat) {
        sec += ((tp.beat - prevBeat) * 60) / currBpm
        prevBeat = tp.beat
      }
      currBpm = tp.bpm
    }
    sec += ((beat - prevBeat) * 60) / currBpm
    return sec
  }

  const secondsToBeats = (seconds: number): number => {
    let beat = 0
    let remainingSec = Math.max(0, seconds)
    let prevBeat = 0
    let currBpm = tempoPoints[0].bpm
    for (let i = 1; i < tempoPoints.length; i++) {
      const nextBeat = tempoPoints[i].beat
      const segSec = ((nextBeat - prevBeat) * 60) / currBpm
      if (remainingSec <= segSec) {
        return beat + (remainingSec * currBpm) / 60
      }
      remainingSec -= segSec
      beat = nextBeat
      prevBeat = nextBeat
      currBpm = tempoPoints[i].bpm
    }
    return beat + (remainingSec * currBpm) / 60
  }

  // Convert tempo points & time signatures to seconds
  for (const tp of tempoPoints) {
    bpms.push({ time: beatToSeconds(tp.beat), bpm: tp.bpm })
  }
  for (const ts of timeSignatures) {
    ts.time = beatToSeconds(ts.time)
  }

  // Build SongMeasure array
  for (let i = 0; i < measureBeatStarts.length; i++) {
    const startSec = beatToSeconds(measureBeatStarts[i])
    const endSec = beatToSeconds(measureBeatStarts[i] + measureBeatDurations[i])
    measures.push({
      type: 'measure',
      number: i + 1,
      time: startSec,
      duration: Math.max(0.01, endSec - startSec),
    })
  }

  // Second pass: parse notes and pedal directions across all parts and staves
  let nextTrackOffset = 0

  for (let pIdx = 0; pIdx < parts.length; pIdx++) {
    const partEl = parts[pIdx]
    const partMeasures = getDirectChildren(partEl, 'measure')

    // Determine how many staves this part has (e.g., 2 for piano grand staff)
    let stavesCount = 1
    for (const mEl of partMeasures) {
      const attrs = getDirectChild(mEl, 'attributes')
      const stavesText = attrs ? getDirectChildText(attrs, 'staves') : null
      if (stavesText && Number(stavesText) > stavesCount) {
        stavesCount = Number(stavesText)
      }
    }

    for (let s = 0; s < stavesCount; s++) {
      const trackId = nextTrackOffset + s
      tracks[trackId] = {
        name: stavesCount === 2 ? (s === 0 ? 'Right Hand' : 'Left Hand') : `Part ${pIdx + 1}`,
        instrument: 'acoustic_grand_piano',
        program: 0,
      }
    }

    let divisions = 1
    let currentVelocity = 80
    let partTransposeSemis = 0
    // Track open tied notes by `${trackId}:${midiNote}`
    const openTies = new Map<string, SongNote>()

    for (let mIdx = 0; mIdx < partMeasures.length; mIdx++) {
      const mEl = partMeasures[mIdx]
      const measureStartBeat = measureBeatStarts[mIdx] ?? 0
      let cursorBeat = measureStartBeat
      let lastChordStartBeat = measureStartBeat
      const chordGroups = new Map<string, SongNote[]>()
      const arpeggiatedChordDirs = new Map<string, 'up' | 'down'>()

      for (const child of Array.from(mEl.children)) {
        const tag = child.tagName

        if (tag === 'attributes') {
          const divText = getDirectChildText(child, 'divisions')
          if (divText && Number(divText) > 0) {
            divisions = Number(divText)
          }
          const transposeEl = getDirectChild(child, 'transpose')
          if (transposeEl) {
            const chromatic = Number(getDirectChildText(transposeEl, 'chromatic') ?? 0)
            const octaveChange = Number(getDirectChildText(transposeEl, 'octave-change') ?? 0)
            partTransposeSemis = chromatic + octaveChange * 12
          }
        } else if (tag === 'backup') {
          const dur = Number(getDirectChildText(child, 'duration') ?? 0)
          cursorBeat = Math.max(measureStartBeat, cursorBeat - dur / divisions)
        } else if (tag === 'forward') {
          const dur = Number(getDirectChildText(child, 'duration') ?? 0)
          cursorBeat += dur / divisions
        } else if (tag === 'direction') {
          const dirType = getDirectChild(child, 'direction-type')
          const dynamicsEl = dirType ? getDirectChild(dirType, 'dynamics') : null
          if (dynamicsEl) {
            for (const dynChild of Array.from(dynamicsEl.children)) {
              const dynName = dynChild.tagName.toLowerCase() as DynamicMarking
              const vel = DYNAMIC_VELOCITY[dynName]
              if (vel !== undefined) {
                currentVelocity = vel
                const mNum = mIdx + 1
                const last = dynamicMarkings[dynamicMarkings.length - 1]
                if (!last || last.measure !== mNum || last.dynamic !== dynName) {
                  dynamicMarkings.push({ measure: mNum, dynamic: dynName })
                }
                break
              }
            }
          }
          const pedalEl = dirType ? getDirectChild(dirType, 'pedal') : null
          if (pedalEl) {
            const pType = pedalEl.getAttribute('type')
            const staffNum = Number(getDirectChildText(child, 'staff') ?? 1)
            const trackId = nextTrackOffset + Math.max(0, Math.min(stavesCount - 1, staffNum - 1))
            if (pType === 'start' || pType === 'continue') {
              sustainEvents.push({ time: beatToSeconds(cursorBeat), value: true, track: trackId })
            } else if (pType === 'stop') {
              sustainEvents.push({ time: beatToSeconds(cursorBeat), value: false, track: trackId })
            } else if (pType === 'change') {
              const t = beatToSeconds(cursorBeat)
              sustainEvents.push({ time: t, value: false, track: trackId })
              sustainEvents.push({ time: t + 0.005, value: true, track: trackId })
            }
          }
        } else if (tag === 'note') {
          const isGrace = getDirectChild(child, 'grace') !== null
          if (isGrace) continue

          const isRest = getDirectChild(child, 'rest') !== null
          const isChord = getDirectChild(child, 'chord') !== null
          const durDiv = Number(getDirectChildText(child, 'duration') ?? 0)
          const durBeats = durDiv / divisions

          const noteStartBeat = isChord ? lastChordStartBeat : cursorBeat
          if (!isChord) {
            lastChordStartBeat = cursorBeat
            cursorBeat += durBeats
          }

          if (isRest) continue

          const pitchEl = getDirectChild(child, 'pitch')
          if (!pitchEl) continue

          const step = getDirectChildText(pitchEl, 'step') ?? 'C'
          const octave = Number(getDirectChildText(pitchEl, 'octave') ?? 4)
          const alter = Number(getDirectChildText(pitchEl, 'alter') ?? 0)
          const midiNote = Math.max(
            0,
            Math.min(127, pitchToMidi(step, octave, alter) + partTransposeSemis),
          )

          const staffNum = Number(getDirectChildText(child, 'staff') ?? 1)
          const trackId = nextTrackOffset + Math.max(0, Math.min(stavesCount - 1, staffNum - 1))

          const notationsEl = getDirectChild(child, 'notations')
          const arpeggiateEl = notationsEl ? getDirectChild(notationsEl, 'arpeggiate') : null

          const startSec = beatToSeconds(noteStartBeat)
          const endSec = beatToSeconds(noteStartBeat + durBeats)
          const durSec = Math.max(0.02, endSec - startSec)

          const ties = getDirectChildren(child, 'tie').map((t) => t.getAttribute('type'))
          const hasTieStop = ties.includes('stop')
          const hasTieStart = ties.includes('start')
          const tieKey = `${trackId}:${midiNote}`

          if (hasTieStop && openTies.has(tieKey)) {
            const existing = openTies.get(tieKey)!
            existing.duration = Math.max(existing.duration, endSec - existing.time)
            if (!hasTieStart) {
              openTies.delete(tieKey)
            }
            continue
          }

          const songNote: SongNote = {
            type: 'note',
            midiNote,
            track: trackId,
            time: startSec,
            duration: durSec,
            velocity: currentVelocity,
            measure: mIdx + 1,
          }
          notes.push(songNote)

          const chordKey = `${trackId}:${Math.round(noteStartBeat * 1000)}`
          const chordList = chordGroups.get(chordKey)
          if (chordList) chordList.push(songNote)
          else chordGroups.set(chordKey, [songNote])

          if (arpeggiateEl) {
            const dir = arpeggiateEl.getAttribute('direction') === 'down' ? 'down' : 'up'
            arpeggiatedChordDirs.set(chordKey, dir)
          }

          if (hasTieStart) {
            openTies.set(tieKey, songNote)
          }
        }
      }

      // Stagger chords explicitly tagged with <arpeggiate/> (even if marked on a single note in the chord)
      for (const [chordKey, dir] of arpeggiatedChordDirs.entries()) {
        const group = chordGroups.get(chordKey)
        if (!group || group.length < 2) continue
        group.sort((a, b) => (dir === 'down' ? b.midiNote - a.midiNote : a.midiNote - b.midiNote))
        const maxRollSpan = Math.min(0.45, group[0].duration * 0.5)
        const stepSec = Math.min(0.072, maxRollSpan / group.length)
        for (let k = 1; k < group.length; k++) {
          const offset = k * stepSec
          group[k].time += offset
          group[k].duration = Math.max(0.04, group[k].duration - offset)
        }
      }
    }

    nextTrackOffset += stavesCount
  }

  notes.sort((a, b) => a.time - b.time)
  sustainEvents.sort((a, b) => a.time - b.time)

  const duration =
    notes.length > 0
      ? Math.max(...notes.map((n) => n.time + n.duration))
      : measures.length > 0
        ? measures[measures.length - 1].time + measures[measures.length - 1].duration
        : 0

  return {
    duration,
    measures,
    notes,
    sustainEvents,
    dynamicMarkings,
    tracks,
    bpms,
    timeSignature: primaryTimeSig,
    timeSignatures,
    keySignature,
    items: [...measures, ...notes].sort((a, b) => a.time - b.time),
    ppq,
    secondsToTicks: (seconds) => secondsToBeats(seconds) * ppq,
    ticksToSeconds: (ticks) => beatToSeconds(ticks / ppq),
  }
}
