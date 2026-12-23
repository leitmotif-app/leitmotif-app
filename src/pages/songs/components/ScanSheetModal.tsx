import {
  buildMultiPageSong,
  scanSheetImageData,
  serializeMidi,
  staffRowToMidi,
  type DetectedNote,
  type ScanResult,
  type StaffMode,
} from '@/features/parsers'
import { importMusicFiles } from '@/features/persist'
import { getKey, getKeySignatures, KEY_SIGNATURE } from '@/features/theory'
import {
  ClipboardPaste,
  Crop,
  Minus,
  MousePointerClick,
  Play,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

type CropRect = { x: number; y: number; w: number; h: number } // normalized 0..1
type ToolMode = 'edit' | 'crop'

type ScanPage = {
  id: number
  sourceCanvas: HTMLCanvasElement
  crop: CropRect | null
  baseResult: ScanResult | null
  notes: DetectedNote[]
}

type ScanSheetModalProps = {
  initialImageBlob?: Blob | null
  onClose: () => void
  onImported: (songId: string, options?: { temporary?: boolean }) => void
}

function makeCroppedCanvas(
  sourceCanvas: HTMLCanvasElement,
  crop: CropRect | null,
): HTMLCanvasElement | null {
  const sx = crop ? Math.round(crop.x * sourceCanvas.width) : 0
  const sy = crop ? Math.round(crop.y * sourceCanvas.height) : 0
  const sw = crop ? Math.max(20, Math.round(crop.w * sourceCanvas.width)) : sourceCanvas.width
  const sh = crop ? Math.max(20, Math.round(crop.h * sourceCanvas.height)) : sourceCanvas.height

  const out = document.createElement('canvas')
  out.width = sw
  out.height = sh
  const ctx = out.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh)
  return out
}

export default function ScanSheetModal({
  initialImageBlob,
  onClose,
  onImported,
}: ScanSheetModalProps) {
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const nextIdRef = useRef(1)
  const panStateRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    scrollLeft: number
    scrollTop: number
    moved: boolean
  } | null>(null)
  const fitWidthRef = useRef<number>(0)
  const pendingZoomAnchorRef = useRef<{
    imgX: number
    imgY: number
    cursorX: number
    cursorY: number
  } | null>(null)

  const [pages, setPages] = useState<ScanPage[]>([])
  const [activePageId, setActivePageId] = useState<number | null>(null)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null)
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [toolMode, setToolMode] = useState<ToolMode>('edit')
  const [addDuration, setAddDuration] = useState<1 | 2 | 4>(1)
  const [zoom, setZoom] = useState(1)
  const [fitWidth, setFitWidth] = useState(0)

  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [deleteAfterUse, setDeleteAfterUse] = useState(false)

  const [title, setTitle] = useState('Pasted Piece')
  const [bpm, setBpm] = useState(96)
  const [keySignature, setKeySignature] = useState<KEY_SIGNATURE>('C')
  const [timeSig, setTimeSig] = useState<'4/4' | '3/4' | '2/4' | '6/8'>('4/4')
  const [staffMode, setStaffMode] = useState<StaffMode>('grand')

  const timeSignatureObj = useMemo(() => {
    const [num, den] = timeSig.split('/').map(Number)
    return { numerator: num || 4, denominator: den || 4 }
  }, [timeSig])

  const scanCanvas = useCallback(
    (sourceCanvas: HTMLCanvasElement, crop: CropRect | null): ScanResult | null => {
      const cropped = makeCroppedCanvas(sourceCanvas, crop)
      if (!cropped) return null
      const ctx = cropped.getContext('2d')
      if (!ctx) return null
      const imgData = ctx.getImageData(0, 0, cropped.width, cropped.height)
      return scanSheetImageData(
        { data: imgData.data, width: imgData.width, height: imgData.height },
        {
          title: title.trim() || 'Pasted Piece',
          bpm,
          keySignature,
          timeSignature: timeSignatureObj,
          staffMode,
        },
      )
    },
    [title, bpm, keySignature, timeSignatureObj, staffMode],
  )

  const appendImageBlob = useCallback(
    (blob: Blob) => {
      setError(null)
      const url = URL.createObjectURL(blob)
      const img = new Image()
      img.onload = () => {
        const maxW = 1600
        const scale = Math.min(1, maxW / img.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          const id = nextIdRef.current++
          let scan: ScanResult | null = null
          try {
            scan = scanCanvas(canvas, null)
          } catch {
            setError('Failed to analyze this image. Try copying a cleaner screenshot.')
          }
          const newPage: ScanPage = {
            id,
            sourceCanvas: canvas,
            crop: null,
            baseResult: scan,
            notes: scan?.notes ?? [],
          }
          setPages((prev) => [...prev, newPage])
          setActivePageId(id)
          setToolMode('edit')
          if (scan && scan.staves.length === 0) {
            setError('No staves detected on this page. Try cropping closer to the music lines.')
          }
        }
        URL.revokeObjectURL(url)
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        setError('Could not read the pasted image. Try copying the sheet area again.')
      }
      img.src = url
    },
    [scanCanvas],
  )

  const loadedInitialRef = useRef<Blob | null>(null)
  useEffect(() => {
    if (initialImageBlob && loadedInitialRef.current !== initialImageBlob) {
      loadedInitialRef.current = initialImageBlob
      appendImageBlob(initialImageBlob)
    }
  }, [initialImageBlob, appendImageBlob])

  // Rescan all pages whenever key/staffMode/timeSig changes
  const prevScanKeyRef = useRef(`${keySignature}|${staffMode}|${timeSig}`)
  useEffect(() => {
    const nextKey = `${keySignature}|${staffMode}|${timeSig}`
    if (prevScanKeyRef.current === nextKey) return
    prevScanKeyRef.current = nextKey
    setPages((prev) =>
      prev.map((p) => {
        const scan = scanCanvas(p.sourceCanvas, p.crop)
        return { ...p, baseResult: scan, notes: scan?.notes ?? [] }
      }),
    )
  }, [keySignature, staffMode, timeSig, scanCanvas])

  const pasteFromClipboardButton = useCallback(async () => {
    setError(null)
    if (!navigator.clipboard?.read) {
      setError('Press Ctrl+V (or Cmd+V) directly to paste your screenshot.')
      return
    }
    try {
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'))
        if (imgType) {
          const blob = await item.getType(imgType)
          appendImageBlob(blob)
          return
        }
      }
      setError('No image found in your clipboard. Copy a screenshot first, then paste.')
    } catch {
      setError('Clipboard access was blocked. Press Ctrl+V (or Cmd+V) directly instead.')
    }
  }, [appendImageBlob])

  // Global paste listener appends a new page each time you Ctrl+V
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile()
          if (blob) {
            e.preventDefault()
            appendImageBlob(blob)
            break
          }
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [appendImageBlob])

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0] ?? null,
    [pages, activePageId],
  )

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const canvas = overlayCanvasRef.current
      if (canvas) {
        const cRect = canvas.getBoundingClientRect()
        const vRect = el.getBoundingClientRect()
        if (fitWidthRef.current === 0 && cRect.width > 0) {
          fitWidthRef.current = cRect.width
          setFitWidth(cRect.width)
        }
        if (cRect.width > 0 && cRect.height > 0) {
          pendingZoomAnchorRef.current = {
            imgX: Math.max(0, Math.min(1, (e.clientX - cRect.left) / cRect.width)),
            imgY: Math.max(0, Math.min(1, (e.clientY - cRect.top) / cRect.height)),
            cursorX: e.clientX - vRect.left,
            cursorY: e.clientY - vRect.top,
          }
        }
      }
      const step = e.deltaY < 0 ? 0.15 : -0.15
      setZoom((prev) => Math.max(1, Math.min(5, Number((prev + step).toFixed(2)))))
    }
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [activePage?.id])

  // Keep the exact image point under the cursor after zoom changes
  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current
    const el = viewportRef.current
    const canvas = overlayCanvasRef.current
    if (!anchor || !el || !canvas) return
    pendingZoomAnchorRef.current = null
    if (zoom <= 1) {
      el.scrollLeft = 0
      el.scrollTop = 0
      return
    }
    const cRect = canvas.getBoundingClientRect()
    const vRect = el.getBoundingClientRect()
    const targetXInViewport = cRect.left - vRect.left + el.scrollLeft + anchor.imgX * cRect.width
    const targetYInViewport = cRect.top - vRect.top + el.scrollTop + anchor.imgY * cRect.height
    el.scrollLeft = targetXInViewport - anchor.cursorX
    el.scrollTop = targetYInViewport - anchor.cursorY
  }, [zoom])

  // Reset captured fit width when page or crop changes
  useEffect(() => {
    fitWidthRef.current = 0
    setFitWidth(0)
    setZoom(1)
  }, [activePage?.id, activePage?.crop])

  const croppedCanvas = useMemo(
    () => (activePage ? makeCroppedCanvas(activePage.sourceCanvas, activePage.crop) : null),
    [activePage],
  )

  const totalNotes = useMemo(() => pages.reduce((sum, p) => sum + p.notes.length, 0), [pages])

  // Draw annotated overlay canvas for the active page
  useEffect(() => {
    const canvas = overlayCanvasRef.current
    if (!canvas || !croppedCanvas || !activePage) return
    canvas.width = croppedCanvas.width
    canvas.height = croppedCanvas.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(croppedCanvas, 0, 0)

    const result = activePage.baseResult
    if (!result) return

    for (const st of result.staves) {
      const color = st.clef === 'treble' ? 'rgba(10, 132, 255, 0.72)' : 'rgba(245, 158, 11, 0.72)'
      ctx.strokeStyle = color
      ctx.lineWidth = Math.max(1.5, canvas.width / 800)
      ctx.strokeRect(
        st.leftX,
        st.topY - st.lineSpacing * 0.4,
        st.rightX - st.leftX,
        st.bottomY - st.topY + st.lineSpacing * 0.8,
      )
      ctx.fillStyle = color
      ctx.font = `bold ${Math.max(11, Math.round(st.lineSpacing * 1.15))}px sans-serif`
      ctx.fillText(st.clef === 'treble' ? 'RH Treble' : 'LH Bass', st.leftX + 4, st.topY - 6)
    }

    for (const n of activePage.notes) {
      const isRH = n.track === 0
      const stroke = isRH ? '#0a84ff' : '#f59e0b'
      const fill = isRH ? 'rgba(10, 132, 255, 0.25)' : 'rgba(245, 158, 11, 0.25)'
      const rx = Math.max(6, n.width * 0.65)
      const ry = Math.max(5, n.height * 0.65)

      ctx.beginPath()
      ctx.ellipse(n.x, n.y, rx, ry, 0, 0, Math.PI * 2)
      ctx.fillStyle = fill
      ctx.fill()
      ctx.strokeStyle = stroke
      ctx.lineWidth = 2
      ctx.stroke()

      const noteName = getKey(n.midiNote)
      const durLabel = n.durationBeats === 4 ? 'W' : n.durationBeats === 2 ? 'H' : ''
      const label = durLabel ? `${noteName}${durLabel}` : noteName
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = 'rgba(0,0,0,0.8)'
      ctx.lineWidth = 3
      ctx.font = `bold ${Math.max(10, Math.round(ry * 1.15))}px sans-serif`
      ctx.strokeText(label, n.x - rx * 0.65, n.y - ry - 4)
      ctx.fillText(label, n.x - rx * 0.65, n.y - ry - 4)
    }

    // Live crop selection rectangle while dragging
    if (toolMode === 'crop' && dragStart && dragCurrent) {
      const rx = Math.min(dragStart.x, dragCurrent.x) * canvas.width
      const ry = Math.min(dragStart.y, dragCurrent.y) * canvas.height
      const rw = Math.abs(dragCurrent.x - dragStart.x) * canvas.width
      const rh = Math.abs(dragCurrent.y - dragStart.y) * canvas.height

      ctx.save()
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)'
      ctx.fillRect(0, 0, canvas.width, ry)
      ctx.fillRect(0, ry + rh, canvas.width, canvas.height - (ry + rh))
      ctx.fillRect(0, ry, rx, rh)
      ctx.fillRect(rx + rw, ry, canvas.width - (rx + rw), rh)

      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = Math.max(2, canvas.width / 450)
      ctx.setLineDash([6, 4])
      ctx.strokeRect(rx, ry, rw, rh)
      ctx.restore()
    }
  }, [croppedCanvas, activePage, toolMode, dragStart, dragCurrent])

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    return {
      nx,
      ny,
      px: nx * e.currentTarget.width,
      py: ny * e.currentTarget.height,
    }
  }

  const updateActivePage = (updater: (page: ScanPage) => ScanPage) => {
    if (!activePage) return
    setPages((prev) => prev.map((p) => (p.id === activePage.id ? updater(p) : p)))
  }

  const removePage = (id: number) => {
    setPages((prev) => {
      const next = prev.filter((p) => p.id !== id)
      if (activePageId === id) {
        setActivePageId(next[0]?.id ?? null)
      }
      return next
    })
  }

  const applyEditClick = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
    if (!activePage?.baseResult) return
    const rect = canvas.getBoundingClientRect()
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
    const px = nx * canvas.width
    const py = ny * canvas.height
    const result = activePage.baseResult

    const hitIdx = activePage.notes.findIndex((n) => {
      const rx = Math.max(10, n.width * 0.85)
      const ry = Math.max(10, n.height * 0.85)
      return Math.abs(px - n.x) <= rx && Math.abs(py - n.y) <= ry
    })
    if (hitIdx !== -1) {
      updateActivePage((p) => ({
        ...p,
        notes: p.notes.filter((_, idx) => idx !== hitIdx),
      }))
      return
    }

    let bestIdx = -1
    let bestDist = Infinity
    for (let i = 0; i < result.staves.length; i++) {
      const st = result.staves[i]
      const s = st.lineSpacing
      if (px < st.leftX || px > st.rightX) continue
      if (py < st.topY - s * 2.5 || py > st.bottomY + s * 2.5) continue
      const midY = (st.topY + st.bottomY) / 2
      const dist = Math.abs(py - midY)
      if (dist < bestDist) {
        bestDist = dist
        bestIdx = i
      }
    }
    if (bestIdx === -1) return

    const st = result.staves[bestIdx]
    const s = st.lineSpacing
    const staffRow = Math.round(((py - st.topY) / s) * 2)
    const snappedY = st.topY + (staffRow / 2) * s
    const midiNote = staffRowToMidi(staffRow, st.clef, keySignature)
    const newNote: DetectedNote = {
      x: px,
      y: snappedY,
      width: Math.max(8, s * 1.15),
      height: Math.max(6, s * 0.85),
      staffIndex: bestIdx,
      staffRow,
      midiNote,
      filled: addDuration === 1,
      hasStem: addDuration !== 4,
      durationBeats: addDuration,
      track: st.track,
      systemIndex: st.systemIndex,
    }
    updateActivePage((p) => ({
      ...p,
      notes: [...p.notes, newNote].sort(
        (a, b) => a.systemIndex - b.systemIndex || a.x - b.x || a.track - b.track,
      ),
    }))
  }

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePage) return
    const pt = getCanvasPoint(e)
    if (toolMode === 'crop') {
      e.currentTarget.setPointerCapture(e.pointerId)
      setDragStart({ x: pt.nx, y: pt.ny })
      setDragCurrent({ x: pt.nx, y: pt.ny })
      return
    }

    // In edit mode: start tracking LMB drag to pan, or treat a short click as add/remove note
    if (e.button !== 0) return
    const vp = viewportRef.current
    e.currentTarget.setPointerCapture(e.pointerId)
    panStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: vp?.scrollLeft ?? 0,
      scrollTop: vp?.scrollTop ?? 0,
      moved: false,
    }
  }

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (toolMode === 'crop' && dragStart) {
      const pt = getCanvasPoint(e)
      setDragCurrent({ x: pt.nx, y: pt.ny })
      return
    }

    const pan = panStateRef.current
    if (!pan || pan.pointerId !== e.pointerId) return
    const dx = e.clientX - pan.startX
    const dy = e.clientY - pan.startY
    if (Math.hypot(dx, dy) > 5) {
      pan.moved = true
    }
    if (pan.moved && viewportRef.current) {
      viewportRef.current.scrollLeft = pan.scrollLeft - dx
      viewportRef.current.scrollTop = pan.scrollTop - dy
    }
  }

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    if (toolMode === 'edit') {
      const pan = panStateRef.current
      panStateRef.current = null
      if (pan && !pan.moved) {
        applyEditClick(e.currentTarget, e.clientX, e.clientY)
      }
      return
    }

    if (toolMode !== 'crop' || !dragStart || !activePage) return
    const end = getCanvasPoint(e)
    const x = Math.min(dragStart.x, end.nx)
    const y = Math.min(dragStart.y, end.ny)
    const w = Math.abs(end.nx - dragStart.x)
    const h = Math.abs(end.ny - dragStart.y)
    setDragStart(null)
    setDragCurrent(null)
    if (w > 0.04 && h > 0.04) {
      const base = activePage.crop ?? { x: 0, y: 0, w: 1, h: 1 }
      const nextCrop: CropRect = {
        x: base.x + x * base.w,
        y: base.y + y * base.h,
        w: w * base.w,
        h: h * base.h,
      }
      const scan = scanCanvas(activePage.sourceCanvas, nextCrop)
      updateActivePage((p) => ({
        ...p,
        crop: nextCrop,
        baseResult: scan,
        notes: scan?.notes ?? [],
      }))
      setToolMode('edit')
    }
  }

  const handleSaveAndPlay = async () => {
    if (totalNotes === 0) return
    setIsSaving(true)
    setError(null)
    try {
      const pagePayloads = pages
        .filter((p) => p.baseResult && p.notes.length > 0)
        .map((p) => ({
          staves: p.baseResult!.staves,
          notes: p.notes,
        }))
      const song = buildMultiPageSong(pagePayloads, {
        title: title.trim() || 'Pasted Piece',
        bpm,
        keySignature,
        timeSignature: timeSignatureObj,
        staffMode,
      })
      const midiBytes = serializeMidi(song)
      const safeName = (title.trim() || 'pasted-piece').replace(/[^a-z0-9-_ ]+/gi, '').trim()
      const file = new File([new Uint8Array(midiBytes)], `${safeName || 'pasted-piece'}.mid`, {
        type: 'audio/midi',
      })
      const imported = await importMusicFiles([file])
      const firstId = imported[0]?.id
      if (firstId) {
        onImported(firstId, { temporary: deleteAfterUse })
      } else {
        setError('Could not save the scanned song.')
      }
    } catch {
      setError('Could not save the scanned song.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      className={`border-sr-line bg-sr-surface text-sr-ink mx-auto flex max-h-[88vh] flex-col overflow-hidden rounded-2xl border shadow-2xl ${
        activePage ? 'w-full' : 'w-full max-w-[460px]'
      }`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setIsDraggingFile(true)
        }
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault()
        setIsDraggingFile(false)
        const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'))
        for (const f of files) {
          appendImageBlob(f)
        }
      }}
    >
      {/* Header */}
      <div className="border-sr-line flex items-center justify-between border-b px-5 py-3.5">
        <h2 className="text-sr-ink text-[15px] font-semibold tracking-[-0.01em]">
          Paste sheet music
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition"
          aria-label="Close paste scanner"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Pages strip + toolbar (only shown once at least one page is loaded) */}
      {activePage && (
        <>
          <div className="border-sr-line bg-sr-surface-2/30 flex flex-wrap items-center gap-1.5 border-b px-5 py-2">
            {pages.map((p, idx) => (
              <div
                key={p.id}
                className={`inline-flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-2.5 text-xs transition ${
                  p.id === activePage.id
                    ? 'border-sr-line-2 bg-sr-surface-3 text-sr-ink font-medium'
                    : 'border-sr-line bg-sr-surface text-sr-ink-2 hover:text-sr-ink'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActivePageId(p.id)}
                  className="cursor-pointer"
                >
                  Page {idx + 1}
                  <span className="ml-1 font-mono text-[10px] opacity-65">{p.notes.length}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove page ${idx + 1}`}
                  onClick={() => removePage(p.id)}
                  className="text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink flex h-4 w-4 cursor-pointer items-center justify-center rounded-full"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={pasteFromClipboardButton}
              className="border-sr-line-2 text-sr-ink-2 hover:border-sr-ink/40 hover:text-sr-ink inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed px-2.5 py-0.5 text-xs transition"
            >
              <Plus className="h-3 w-3" />
              <span>Add page</span>
            </button>
          </div>

          <div className="border-sr-line bg-sr-surface-2/40 flex flex-wrap items-center gap-2 border-b px-5 py-2">
            <div className="border-sr-line bg-sr-surface inline-flex rounded-full border p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setToolMode('edit')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 transition ${
                  toolMode === 'edit'
                    ? 'bg-sr-surface-3 text-sr-ink font-medium'
                    : 'text-sr-ink-2 hover:text-sr-ink'
                }`}
              >
                <MousePointerClick className="h-3 w-3" />
                <span>Edit notes</span>
              </button>
              <button
                type="button"
                onClick={() => setToolMode('crop')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 transition ${
                  toolMode === 'crop'
                    ? 'bg-sr-surface-3 text-sr-ink font-medium'
                    : 'text-sr-ink-2 hover:text-sr-ink'
                }`}
              >
                <Crop className="h-3 w-3" />
                <span>Crop</span>
              </button>
            </div>

            {toolMode === 'edit' && (
              <div
                className="border-sr-line bg-sr-surface text-sr-ink-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]"
                title="Note length when clicking an empty spot on a staff to add a note"
              >
                <span className="pl-0.5 text-[10px] opacity-70">Add:</span>
                {([1, 2, 4] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setAddDuration(d)}
                    className={`cursor-pointer rounded-full px-2 py-0.5 transition ${
                      addDuration === d
                        ? 'bg-sr-ink text-sr-surface font-semibold'
                        : 'hover:bg-sr-surface-2 hover:text-sr-ink'
                    }`}
                  >
                    {d === 1 ? '1/4' : d === 2 ? '1/2' : 'Whole'}
                  </button>
                ))}
              </div>
            )}

            <div className="border-sr-line bg-sr-surface text-sr-ink-2 inline-flex items-center gap-0.5 rounded-full border px-1 py-0.5 text-[11px]">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                className="hover:bg-sr-surface-2 hover:text-sr-ink flex h-5 w-5 cursor-pointer items-center justify-center rounded-full"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Reset zoom to 100%"
                onClick={() => setZoom(1)}
                className="text-sr-ink min-w-[40px] cursor-pointer text-center font-mono text-[10px] hover:opacity-80"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => {
                  if (fitWidthRef.current === 0 && overlayCanvasRef.current) {
                    const w = overlayCanvasRef.current.getBoundingClientRect().width
                    if (w > 0) {
                      fitWidthRef.current = w
                      setFitWidth(w)
                    }
                  }
                  setZoom((z) => Math.min(5, Number((z + 0.25).toFixed(2))))
                }}
                className="hover:bg-sr-surface-2 hover:text-sr-ink flex h-5 w-5 cursor-pointer items-center justify-center rounded-full"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const scan = scanCanvas(activePage.sourceCanvas, null)
                updateActivePage((p) => ({
                  ...p,
                  crop: null,
                  baseResult: scan,
                  notes: scan?.notes ?? [],
                }))
              }}
              className="border-sr-line bg-sr-surface text-sr-ink-2 hover:text-sr-ink ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition"
            >
              <RefreshCw className="h-3 w-3" />
              <span>{activePage.crop ? 'Reset crop' : 'Rescan'}</span>
            </button>
          </div>
        </>
      )}

      {/* Main preview area */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-5">
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {!activePage && (
          <div
            className={`flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed px-6 py-10 text-center transition ${
              isDraggingFile
                ? 'border-sr-ink/60 bg-sr-surface-2'
                : 'border-sr-line-2 bg-sr-surface-2/30'
            }`}
          >
            <div className="space-y-1">
              <p className="text-sr-ink text-sm font-medium">Drop or paste screenshots</p>
              <p className="text-sr-ink-2 text-xs">
                Press{' '}
                <kbd className="border-sr-line-2 bg-sr-surface text-sr-ink rounded border px-1.5 py-0.5 font-mono text-[10px]">
                  Ctrl+V
                </kbd>{' '}
                or{' '}
                <kbd className="border-sr-line-2 bg-sr-surface text-sr-ink rounded border px-1.5 py-0.5 font-mono text-[10px]">
                  Cmd+V
                </kbd>{' '}
                to add one or more pages.
              </p>
            </div>
            <button
              type="button"
              onClick={pasteFromClipboardButton}
              className="bg-sr-ink text-sr-surface inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition hover:opacity-90 active:scale-95"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              <span>Paste from clipboard</span>
            </button>
          </div>
        )}

        {activePage && (
          <div className="flex flex-col gap-3">
            <div
              ref={viewportRef}
              className={`border-sr-line relative overflow-auto rounded-xl border bg-[#18191e] ${
                zoom > 1 ? 'max-h-[460px]' : 'flex max-h-[460px] items-center justify-center'
              }`}
            >
              <canvas
                ref={overlayCanvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={() => {
                  panStateRef.current = null
                  setDragStart(null)
                  setDragCurrent(null)
                }}
                style={
                  zoom > 1 && fitWidth > 0
                    ? {
                        width: `${Math.round(fitWidth * zoom)}px`,
                        height: 'auto',
                        maxWidth: 'none',
                        maxHeight: 'none',
                      }
                    : undefined
                }
                className={`block touch-none select-none ${
                  zoom > 1 ? 'mx-auto' : 'h-auto max-h-[460px] w-auto max-w-full'
                } ${
                  toolMode === 'crop'
                    ? 'cursor-crosshair'
                    : zoom > 1
                      ? 'cursor-grab active:cursor-grabbing'
                      : 'cursor-pointer'
                }`}
              />
            </div>

            <div className="text-sr-ink-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2">
                <span className="inline-block h-2 w-2 rounded-full bg-[#0a84ff]" />
                <span>RH Treble</span>
                <span className="ml-2 inline-block h-2 w-2 rounded-full bg-[#f59e0b]" />
                <span>LH Bass</span>
                <span className="text-sr-ink-2 ml-2">
                  Click a note to remove, or click a staff line to add
                </span>
              </span>
              <span className="text-sr-ink font-mono text-[11px]">
                {pages.length} {pages.length === 1 ? 'page' : 'pages'}, {totalNotes}{' '}
                {totalNotes === 1 ? 'note' : 'notes'}
              </span>
            </div>

            {/* Scan settings row */}
            <div className="border-sr-line bg-sr-surface-2/50 grid grid-cols-2 gap-3 rounded-xl border p-3 sm:grid-cols-5">
              <label className="text-sr-ink-2 col-span-2 flex flex-col gap-1 text-[11px] sm:col-span-1">
                <span>Title</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-ink/50 rounded-md border px-2 py-1 text-xs outline-none"
                />
              </label>

              <label className="text-sr-ink-2 flex flex-col gap-1 text-[11px]">
                <span>BPM</span>
                <input
                  type="number"
                  min={30}
                  max={240}
                  value={bpm}
                  onChange={(e) =>
                    setBpm(Math.max(30, Math.min(240, Number(e.target.value) || 96)))
                  }
                  className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-ink/50 rounded-md border px-2 py-1 text-xs outline-none"
                />
              </label>

              <label className="text-sr-ink-2 flex flex-col gap-1 text-[11px]">
                <span>Key</span>
                <select
                  value={keySignature}
                  onChange={(e) => setKeySignature(e.target.value as KEY_SIGNATURE)}
                  className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-ink/50 rounded-md border px-2 py-1 text-xs outline-none"
                >
                  {getKeySignatures().map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sr-ink-2 flex flex-col gap-1 text-[11px]">
                <span>Time</span>
                <select
                  value={timeSig}
                  onChange={(e) => setTimeSig(e.target.value as typeof timeSig)}
                  className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-ink/50 rounded-md border px-2 py-1 text-xs outline-none"
                >
                  <option value="4/4">4/4</option>
                  <option value="3/4">3/4</option>
                  <option value="2/4">2/4</option>
                  <option value="6/8">6/8</option>
                </select>
              </label>

              <label className="text-sr-ink-2 flex flex-col gap-1 text-[11px]">
                <span>Staves</span>
                <select
                  value={staffMode}
                  onChange={(e) => setStaffMode(e.target.value as StaffMode)}
                  className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-ink/50 rounded-md border px-2 py-1 text-xs outline-none"
                >
                  <option value="grand">Grand staff</option>
                  <option value="treble">Treble only</option>
                  <option value="bass">Bass only</option>
                </select>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Footer (only shown once at least one page is loaded) */}
      {activePage && (
        <div className="border-sr-line flex items-center justify-between gap-3 border-t px-5 py-3">
          <label className="text-sr-ink-2 hover:text-sr-ink flex cursor-pointer items-center gap-2 text-xs transition select-none">
            <input
              type="checkbox"
              checked={deleteAfterUse}
              onChange={(e) => setDeleteAfterUse(e.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer accent-[#0a84ff]"
            />
            <span>Delete after use</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="border-sr-line text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink cursor-pointer rounded-full border px-4 py-1.5 text-xs font-medium transition"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={totalNotes === 0 || isSaving}
              onClick={handleSaveAndPlay}
              className="bg-sr-ink text-sr-surface inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{isSaving ? 'Saving...' : deleteAfterUse ? 'Play once' : 'Save & play'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
