import { describe, expect, test } from 'bun:test'
import { computeSongMasterySummary, mergeBarResult } from './mastery'

describe('bar mastery', () => {
  test('marks a bar mastered only when accuracy >= 90% AND tempo >= 100% in the same attempt', () => {
    // 100% accuracy at 50% speed -> NOT mastered
    const slowRun = mergeBarResult(undefined, {
      songId: 'ode-to-joy.mid',
      totalBars: 16,
      measureNumber: 1,
      hand: 'both',
      accuracy: 100,
      tempoPercent: 50,
      timestamp: 1000,
    })
    expect(slowRun.mastered).toBe(false)
    expect(slowRun.newlyMastered).toBe(false)
    expect(slowRun.data.bars[1].both?.bestAccuracy).toBe(100)
    expect(slowRun.data.bars[1].both?.bestTempo).toBe(50)

    // 70% accuracy at 100% speed -> still NOT mastered
    const fastSloppyRun = mergeBarResult(slowRun.data, {
      songId: 'ode-to-joy.mid',
      totalBars: 16,
      measureNumber: 1,
      hand: 'both',
      accuracy: 70,
      tempoPercent: 100,
      timestamp: 2000,
    })
    expect(fastSloppyRun.mastered).toBe(false)
    expect(fastSloppyRun.data.bars[1].both?.bestTempo).toBe(100)
    expect(fastSloppyRun.data.bars[1].both?.bestAccuracyAtFullTempo).toBe(70)

    // 92% accuracy at 100% speed -> newly mastered!
    const masteredRun = mergeBarResult(fastSloppyRun.data, {
      songId: 'ode-to-joy.mid',
      totalBars: 16,
      measureNumber: 1,
      hand: 'both',
      accuracy: 92,
      tempoPercent: 100,
      timestamp: 3000,
    })
    expect(masteredRun.mastered).toBe(true)
    expect(masteredRun.newlyMastered).toBe(true)
    expect(masteredRun.data.bars[1].both?.attempts).toBe(3)

    // Subsequent run stays mastered, newlyMastered = false
    const repeatRun = mergeBarResult(masteredRun.data, {
      songId: 'ode-to-joy.mid',
      totalBars: 16,
      measureNumber: 1,
      hand: 'both',
      accuracy: 95,
      tempoPercent: 100,
      timestamp: 4000,
    })
    expect(repeatRun.mastered).toBe(true)
    expect(repeatRun.newlyMastered).toBe(false)
  })

  test('tracks both, left, and right hands independently and computes summary percent', () => {
    let data = mergeBarResult(undefined, {
      songId: 'ode-to-joy.mid',
      totalBars: 4,
      measureNumber: 1,
      hand: 'right',
      accuracy: 100,
      tempoPercent: 100,
    }).data

    data = mergeBarResult(data, {
      songId: 'ode-to-joy.mid',
      totalBars: 4,
      measureNumber: 2,
      hand: 'right',
      accuracy: 90,
      tempoPercent: 100,
    }).data

    data = mergeBarResult(data, {
      songId: 'ode-to-joy.mid',
      totalBars: 4,
      measureNumber: 1,
      hand: 'left',
      accuracy: 95,
      tempoPercent: 100,
    }).data

    expect(computeSongMasterySummary(data, 4, 'right')).toEqual({
      masteredCount: 2,
      totalBars: 4,
      percent: 50,
    })
    expect(computeSongMasterySummary(data, 4, 'left')).toEqual({
      masteredCount: 1,
      totalBars: 4,
      percent: 25,
    })
    expect(computeSongMasterySummary(data, 4, 'both')).toEqual({
      masteredCount: 0,
      totalBars: 4,
      percent: 0,
    })
  })
})
