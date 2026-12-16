import { describe, expect, test } from 'bun:test'
// @ts-expect-error jsdom has no @types installed in this repo
import { JSDOM } from 'jsdom'
import parseAbc from './parse-abc'
import parseLilyPond from './parse-lilypond'
import { isSupportedSongFile, parseSongFile } from './parse-song'
import parseMusicXml from './parse-xml'

// Provide DOMParser in Bun test environment
if (typeof globalThis.DOMParser === 'undefined') {
  const dom = new JSDOM('')
  ;(globalThis as any).DOMParser = dom.window.DOMParser
}

describe('expanded file format parsers', () => {
  test('isSupportedSongFile recognizes MIDI, MusicXML, MXL, ABC, and LilyPond', () => {
    expect(isSupportedSongFile('song.mid')).toBe(true)
    expect(isSupportedSongFile('song.MIDI')).toBe(true)
    expect(isSupportedSongFile('piece.musicxml')).toBe(true)
    expect(isSupportedSongFile('piece.xml')).toBe(true)
    expect(isSupportedSongFile('piece.mxl')).toBe(true)
    expect(isSupportedSongFile('tune.abc')).toBe(true)
    expect(isSupportedSongFile('sonata.ly')).toBe(true)
    expect(isSupportedSongFile('readme.txt')).toBe(false)
  })

  test('parseMusicXml handles grand-staff piano with backup, ties, chords, and pedal markings', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <key><fifths>1</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
      </attributes>
      <direction>
        <sound tempo="120"/>
        <direction-type><pedal type="start"/></direction-type>
        <staff>2</staff>
      </direction>
      <note>
        <pitch><step>G</step><octave>4</octave></pitch>
        <duration>2</duration>
        <staff>1</staff>
      </note>
      <note>
        <chord/>
        <pitch><step>B</step><octave>4</octave></pitch>
        <duration>2</duration>
        <staff>1</staff>
      </note>
      <note>
        <pitch><step>D</step><octave>5</octave></pitch>
        <duration>6</duration>
        <tie type="start"/>
        <staff>1</staff>
      </note>
      <backup><duration>8</duration></backup>
      <note>
        <pitch><step>G</step><octave>2</octave></pitch>
        <duration>8</duration>
        <staff>2</staff>
      </note>
    </measure>
    <measure number="2">
      <note>
        <pitch><step>D</step><octave>5</octave></pitch>
        <duration>4</duration>
        <tie type="stop"/>
        <staff>1</staff>
      </note>
      <direction>
        <direction-type><pedal type="stop"/></direction-type>
        <staff>2</staff>
      </direction>
    </measure>
  </part>
</score-partwise>`

    const song = parseMusicXml(xml)
    expect(song.keySignature).toBe('G')
    expect(song.timeSignature).toEqual({ numerator: 4, denominator: 4 })
    expect(song.measures.length).toBe(2)
    expect(Object.keys(song.tracks).length).toBe(2)

    // G4 (67) + B4 (71) chord at t=0 on track 0, G2 (43) at t=0 on track 1
    const t0Notes = song.notes.filter((n) => Math.abs(n.time) < 0.01)
    expect(t0Notes.map((n) => n.midiNote).sort((a, b) => a - b)).toEqual([43, 67, 71])

    // Tied D5 (74): 3 beats in m1 + 2 beats in m2 = 5 beats @ 120 BPM = 2.5s
    const d5 = song.notes.find((n) => n.midiNote === 74)
    expect(d5).toBeDefined()
    expect(Math.abs((d5?.duration ?? 0) - 2.5)).toBeLessThan(0.05)

    // Sustain pedal start & stop events
    expect(song.sustainEvents?.length).toBe(2)
    expect(song.sustainEvents?.[0].value).toBe(true)
    expect(song.sustainEvents?.[1].value).toBe(false)
  })

  test('parseAbc parses key signature, chords, accidentals, and multi-voice piano', () => {
    const abc = `X:1
T:Test Tune
M:4/4
L:1/4
Q:1/4=120
K:G
V:1
[GBd]2 F ^F | G4 |
V:2
G,4 | G,4 |`

    const song = parseAbc(abc)
    expect(song.keySignature).toBe('G')
    expect(song.measures.length).toBe(2)
    expect(Object.keys(song.tracks).length).toBe(2)
    // In G major, 'F' is F#4 (66) and '^F' is also F#4 (66)
    const rhNotes = song.notes.filter((n) => n.track === 0)
    expect(rhNotes.some((n) => n.midiNote === 66)).toBe(true)
    // Chord [GBd] has 3 notes at t=0 on track 0
    expect(rhNotes.filter((n) => n.time === 0).length).toBe(3)
  })

  test('parseLilyPond parses relative pitch, chords, key, time, tempo, and dual staves', async () => {
    const ly = `\\version "2.24.0"
upper = \\relative c' {
  \\clef treble
  \\key g \\major
  \\time 4/4
  \\tempo 4 = 120
  <g b d>2 fis4 g | a1
}
lower = \\relative c {
  \\clef bass
  g1 | d1
}`

    const song = await parseSongFile('test.ly', new TextEncoder().encode(ly))
    expect(song.keySignature).toBe('G')
    expect(song.timeSignature).toEqual({ numerator: 4, denominator: 4 })
    expect(song.measures.length).toBe(2)
    expect(Object.keys(song.tracks).length).toBe(2)
    expect(song.notes.filter((n) => n.track === 0).length).toBe(6)
    expect(song.notes.filter((n) => n.track === 1).length).toBe(2)
  })

  test('parseMusicXml staggers chords marked with <arpeggiate/> even on a single chord note', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <direction><sound tempo="120"/></direction>
      <note>
        <pitch><step>C</step><octave>5</octave></pitch>
        <duration>4</duration><type>whole</type>
        <notations><arpeggiate/></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>E</step><octave>5</octave></pitch>
        <duration>4</duration><type>whole</type>
      </note>
      <note>
        <chord/>
        <pitch><step>G</step><octave>5</octave></pitch>
        <duration>4</duration><type>whole</type>
      </note>
    </measure>
  </part>
</score-partwise>`

    const song = parseMusicXml(xml)
    expect(song.notes.length).toBe(3)
    expect(song.notes[0].time).toBe(0)
    expect(song.notes[1].time).toBeGreaterThan(song.notes[0].time)
    expect(song.notes[2].time).toBeGreaterThan(song.notes[1].time)
  })
})
