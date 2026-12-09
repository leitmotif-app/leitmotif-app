import type { Song } from '@/types'
import parseAbc from './parse-abc'
import parseLilyPond from './parse-lilypond'
import parseMidi from './parse-midi'
import parseMusicXml, { extractMxlToXmlString } from './parse-xml'

export const SUPPORTED_SONG_EXTENSIONS = [
  '.mid',
  '.midi',
  '.musicxml',
  '.xml',
  '.mxl',
  '.abc',
  '.ly',
] as const

export function isSupportedSongFile(filename: string): boolean {
  const lower = filename.toLowerCase()
  return SUPPORTED_SONG_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

export async function parseSongFile(filename: string, bytes: Uint8Array): Promise<Song> {
  const lower = filename.toLowerCase()
  const decoder = new TextDecoder('utf-8')

  if (lower.endsWith('.mxl')) {
    const xmlStr = await extractMxlToXmlString(bytes)
    return parseMusicXml(xmlStr)
  }
  if (lower.endsWith('.musicxml') || lower.endsWith('.xml')) {
    return parseMusicXml(decoder.decode(bytes))
  }
  if (lower.endsWith('.abc')) {
    return parseAbc(decoder.decode(bytes))
  }
  if (lower.endsWith('.ly')) {
    return parseLilyPond(decoder.decode(bytes))
  }
  return parseMidi(bytes)
}
