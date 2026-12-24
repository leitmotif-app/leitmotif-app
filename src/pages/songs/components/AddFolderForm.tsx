import { Sizer } from '@/components'
import {
  addFolder,
  importMusicFiles,
  isFileSystemAccessSupported,
  isScanningAtom,
  localDirsAtom,
  localSongsAtom,
  removeFolder,
  requiresPermissionAtom,
  scanFolders,
} from '@/features/persist/persistence'
import { useAtomValue } from 'jotai'
import { AlertCircle, Folder, Music, Plus, RefreshCw, Trash2, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export default function ManageFoldersForm({ onClose }: { onClose: () => void }) {
  const isScanning = useAtomValue<boolean | Promise<void>>(isScanningAtom)
  const folders = useAtomValue(localDirsAtom)
  const localSongs = useAtomValue(localSongsAtom)
  const needsPermission = useAtomValue(requiresPermissionAtom)
  const isScanningActive = isScanning !== false
  const [showSpinner, setShowSpinner] = useState(false)
  const spinnerStartRef = useRef<number | null>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const [isImportingFolder, setIsImportingFolder] = useState(false)
  const [importStatus, setImportStatus] = useState<string | null>(null)

  useEffect(() => {
    let isCancelled = false
    const syncSpinner = async () => {
      if (isScanningActive) {
        if (!showSpinner) {
          spinnerStartRef.current = performance.now()
          setShowSpinner(true)
        }
        return
      }
      if (showSpinner) {
        const start = spinnerStartRef.current ?? performance.now()
        const elapsed = performance.now() - start
        const remaining = Math.max(0, 1000 - elapsed)
        if (remaining > 0) {
          await new Promise((resolve) => setTimeout(resolve, remaining))
        }
        if (!isCancelled) {
          setShowSpinner(false)
          spinnerStartRef.current = null
        }
      }
    }
    void syncSpinner()
    return () => {
      isCancelled = true
    }
  }, [isScanningActive, showSpinner])

  const handleScanFolders = async () => {
    if (isScanningActive) {
      return
    }
    spinnerStartRef.current = performance.now()
    setShowSpinner(true)
    await new Promise(requestAnimationFrame)
    await scanFolders()
  }

  if (!isFileSystemAccessSupported()) {
    return (
      <div className="relative flex flex-col gap-5 px-6 pt-6 pb-6 text-base text-zinc-100">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100">Import Music Folder</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Import all supported sheet music &amp; MIDI files from a local folder.
          </p>
        </div>

        <div className="flex items-start gap-3 rounded-md border border-zinc-700/80 bg-zinc-900/70 p-4 text-zinc-300">
          <AlertCircle size={18} className="mt-0.5 shrink-0 text-zinc-400" />
          <div className="text-sm leading-relaxed">
            Live folder syncing requires a Chromium-based browser (File System Access API), but you
            can still select a folder to import its files into your library.
          </div>
        </div>

        {importStatus && (
          <p className="text-sm text-zinc-300" role="status">
            {importStatus}
          </p>
        )}

        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="hidden"
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          onChange={async (e) => {
            const files = e.target.files
            if (!files || files.length === 0) return
            setIsImportingFolder(true)
            setImportStatus(null)
            try {
              const imported = await importMusicFiles(files)
              setImportStatus(
                imported.length > 0
                  ? `Imported ${imported.length} ${imported.length === 1 ? 'piece' : 'pieces'}.`
                  : 'No supported music files were found in that folder.',
              )
            } finally {
              setIsImportingFolder(false)
              e.target.value = ''
            }
          }}
        />

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800/80 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:bg-zinc-700"
          >
            Close
          </button>
          <button
            type="button"
            disabled={isImportingFolder}
            onClick={() => folderInputRef.current?.click()}
            className="flex cursor-pointer items-center gap-2 rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload size={15} />
            {isImportingFolder ? 'Importing…' : 'Select Folder'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto bg-white px-6 pt-6 pb-6">
      <div className="mb-6 border-b border-gray-200 pb-4">
        <h2 className="mb-1 text-xl font-semibold text-gray-900">Folder Management</h2>
        <p className="text-sm text-gray-500">Organize your music collection</p>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="text-[11px] font-semibold tracking-wider text-gray-500 uppercase">
          Folders ({folders.length})
        </div>
        <div className="flex gap-3">
          <button
            onClick={handleScanFolders}
            disabled={isScanningActive}
            className="flex items-center justify-center gap-2 rounded-md px-2 py-1 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 active:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${showSpinner ? 'animate-spin' : ''}`} />
            Scan Folders
          </button>
          <button
            onClick={addFolder}
            className="flex cursor-pointer items-center justify-center gap-2 rounded-md bg-[#0a84ff] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#0a84ff]/90"
          >
            <Plus className="h-4 w-4" />
            Add Folder
          </button>
        </div>
      </div>

      <Sizer height={24} />

      {/* Folders List */}
      <div className="space-y-2">
        {needsPermission && (
          <p className="text-xs text-red-800">
            Please rescan folders to grant access to your music files.
          </p>
        )}

        {folders.length === 0 ? (
          <div className="py-8 text-center">
            <Folder className="mx-auto mb-3 h-12 w-12 text-gray-300" />
            <p className="text-sm text-gray-500">No folders added yet</p>
            <p className="mt-1 text-xs text-gray-400">Add a folder to get started</p>
          </div>
        ) : (
          <div className="space-y-1">
            {folders.map((folder, i) => {
              const songCount = localSongs.get(folder.id)?.length || 0
              return (
                <div
                  key={i}
                  className="group flex items-center justify-between rounded-md border border-gray-200 p-3 transition-colors hover:border-gray-300 hover:bg-gray-50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Folder className="h-4 w-4 flex-shrink-0 text-gray-400" />
                    <div className="min-w-0 flex-1">
                      <p className={'truncate text-sm font-medium text-gray-900'}>
                        {folder.handle.name}
                      </p>
                      <div className="mt-1 flex items-center gap-1">
                        <Music className="h-3 w-3 text-gray-400" />
                        <span className="text-xs text-gray-500">
                          {songCount} {songCount === 1 ? 'song' : 'songs'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      removeFolder(folder.id)
                    }}
                    className="rounded p-1.5 text-gray-400 opacity-0 transition-colors group-hover:opacity-100 hover:bg-red-50 hover:text-red-500"
                    title="Remove folder"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {folders.length > 0 && (
        <div className="mt-6 border-t border-gray-200 pt-4">
          <p className="text-center text-xs text-gray-500">
            Total:{' '}
            {folders.reduce((sum, folder) => sum + (localSongs.get(folder.id)?.length ?? 0), 0)}{' '}
            songs across {folders.length} folders
          </p>
        </div>
      )}
    </div>
  )
}
