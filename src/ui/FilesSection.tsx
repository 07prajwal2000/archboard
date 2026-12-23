import { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  RefreshCw,
} from 'lucide-react'
import {
  createFileInFolder,
  openFolder,
  openFolderFile,
  openLocalFile,
  openRecentFile,
  openRecentFolder,
  saveCurrentFile,
  supportsDirectoryPicker,
  supportsFileSystemAccess,
  useFolderState,
  useRecents,
  type FolderFileEntry,
} from '../io'
import { announce } from './actions'

interface TreeNode {
  name: string
  path: string
  dirs: Map<string, TreeNode>
  files: FolderFileEntry[]
}

function buildTree(entries: FolderFileEntry[]): TreeNode {
  const root: TreeNode = { name: '', path: '', dirs: new Map(), files: [] }
  for (const entry of entries) {
    const parts = entry.path.split('/').filter(Boolean)
    let cur = root
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i]
      const nextPath = cur.path ? `${cur.path}/${seg}` : seg
      let child = cur.dirs.get(seg)
      if (!child) {
        child = { name: seg, path: nextPath, dirs: new Map(), files: [] }
        cur.dirs.set(seg, child)
      }
      cur = child
    }
    cur.files.push(entry)
  }
  return root
}

export function FilesSection() {
  const fsSupported = supportsFileSystemAccess()
  const dirSupported = supportsDirectoryPicker()
  const folder = useFolderState()
  const recents = useRecents()

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')

  const tree = useMemo(() => buildTree(folder.files), [folder.files])

  const toggleDir = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const handleCreate = async () => {
    const name = newName.trim()
    setCreating(false)
    setNewName('')
    setError('')
    try {
      await createFileInFolder(name || undefined)
      announce(name ? `Created ${name}` : 'Created new file in folder')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create file')
    }
  }

  const renderNode = (node: TreeNode, depth: number) => {
    const dirs = Array.from(node.dirs.values()).sort((a, b) => a.name.localeCompare(b.name))
    const files = [...node.files].sort((a, b) => a.name.localeCompare(b.name))
    return (
      <>
        {dirs.map((dir) => {
          const isCollapsed = collapsed.has(dir.path)
          return (
            <div key={dir.path}>
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => toggleDir(dir.path)}
                style={{ paddingLeft: `${depth * 12 + 4}px` }}
                className="w-full flex items-center gap-1 py-1 pr-2 rounded hover:bg-raised text-[12px] text-ink text-left"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5 text-muted shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" />
                )}
                <Folder className="w-3.5 h-3.5 text-muted shrink-0" />
                <span className="truncate">{dir.name}</span>
              </button>
              {!isCollapsed && renderNode(dir, depth + 1)}
            </div>
          )
        })}
        {files.map((file) => (
          <button
            key={file.path}
            type="button"
            onClick={() => {
              void openFolderFile(file).catch((err) => {
                setError(err instanceof Error ? err.message : 'Failed to open file')
              })
            }}
            style={{ paddingLeft: `${depth * 12 + 18}px` }}
            title={file.path}
            className="w-full flex items-center gap-1.5 py-1 pr-2 rounded hover:bg-raised text-[12px] text-ink text-left min-w-0"
          >
            <FileText className="w-3.5 h-3.5 text-muted shrink-0" />
            <span className="truncate flex-1">{file.name}</span>
            <span className="text-[9px] font-mono text-muted shrink-0 uppercase">
              {file.format === 'binary' ? 'archb' : 'json'}
            </span>
          </button>
        ))}
      </>
    )
  }

  return (
    <div className="space-y-3">
      {!fsSupported && (
        <div className="p-2.5 rounded border border-line bg-raised/70 text-[11px] text-muted space-y-2">
          <p className="text-ink font-medium">Direct disk access unavailable</p>
          <p>
            This browser does not support linking local files or folders. Canvases stay unlinked and save as downloads.
          </p>
          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => void openLocalFile()}
              className="h-7 flex-1 px-2 rounded border border-line bg-panel hover:bg-raised text-[11px] text-ink flex items-center justify-center gap-1"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Open</span>
            </button>
            <button
              type="button"
              onClick={() => void saveCurrentFile()}
              className="h-7 flex-1 px-2 rounded border border-line bg-panel hover:bg-raised text-[11px] text-ink flex items-center justify-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
          </div>
        </div>
      )}

      {fsSupported && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void openLocalFile()}
            className="h-7 flex-1 px-2 rounded border border-line bg-raised hover:border-muted/60 text-[11px] text-ink flex items-center justify-center gap-1"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>Open file</span>
          </button>
          {dirSupported && (
            <button
              type="button"
              onClick={() => void openFolder()}
              className="h-7 flex-1 px-2 rounded border border-line bg-raised hover:border-muted/60 text-[11px] text-ink flex items-center justify-center gap-1"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Open folder</span>
            </button>
          )}
        </div>
      )}

      {fsSupported && !folder.name && recents.files.length === 0 && recents.folders.length === 0 && (
        <p className="text-[11px] text-muted border border-dashed border-line rounded p-3 text-center">
          Open a local `.archboard.json` or `.archb` file, or open a folder to browse and autosave directly to disk.
        </p>
      )}

      {(error || folder.error) && (
        <p role="alert" className="text-[11px] text-danger px-1">
          {error || folder.error}
        </p>
      )}

      {dirSupported && folder.name && (
        <section aria-label={`Folder ${folder.name}`} className="space-y-1">
          <div className="flex items-center justify-between gap-1 px-1">
            <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted truncate">
              {folder.name}
            </h3>
            <button
              type="button"
              onClick={() => {
                setNewName('')
                setCreating((v) => !v)
              }}
              aria-label="New file in folder"
              title="New file in folder"
              className="h-5 w-5 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised shrink-0"
            >
              <FilePlus className="w-3.5 h-3.5" />
            </button>
          </div>

          {folder.needsPermission && (
            <button
              type="button"
              onClick={() => void openFolder()}
              className="w-full h-7 px-2 rounded border border-line bg-raised hover:border-accent text-[11px] text-ink flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Reconnect folder</span>
            </button>
          )}

          {creating && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void handleCreate()
              }}
              className="flex items-center gap-1 px-1 pb-1"
            >
              <input
                type="text"
                id="new-folder-file-name"
                name="new-folder-file-name"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setCreating(false)
                }}
                placeholder="diagram.archboard.json"
                aria-label="New file name"
                className="flex-1 h-6 px-1.5 rounded border border-accent bg-panel text-[11px] font-mono text-ink outline-none min-w-0"
              />
              <button
                type="submit"
                className="h-6 px-2 rounded bg-accent text-panel text-[11px] font-medium shrink-0"
              >
                Create
              </button>
            </form>
          )}

          {folder.files.length === 0 ? (
            <p className="text-[11px] text-muted px-1 py-2">
              No `.archboard.json` or `.archb` files found.
            </p>
          ) : (
            <div className="space-y-0.5">{renderNode(tree, 0)}</div>
          )}

          {folder.truncated && (
            <p className="text-[10px] text-muted px-1">Listing truncated (file/depth limit reached).</p>
          )}
        </section>
      )}

      {(recents.files.length > 0 || recents.folders.length > 0) && (
        <section aria-label="Recent local files" className="space-y-1.5 pt-1 border-t border-line">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted px-1">Recents</h3>
          {recents.files.length > 0 && (
            <div className="space-y-0.5">
              {recents.files.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    void openRecentFile(f).catch((err) => {
                      setError(err instanceof Error ? err.message : 'Failed to open recent file')
                    })
                  }}
                  className="w-full flex items-center gap-1.5 px-1.5 py-1 rounded hover:bg-raised text-[12px] text-ink text-left min-w-0"
                >
                  <FileText className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span className="truncate flex-1">{f.name}</span>
                </button>
              ))}
            </div>
          )}
          {recents.folders.length > 0 && (
            <div className="space-y-0.5">
              {recents.folders.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    void openRecentFolder(d).catch((err) => {
                      setError(err instanceof Error ? err.message : 'Failed to open recent folder')
                    })
                  }}
                  className="w-full flex items-center gap-1.5 px-1.5 py-1 rounded hover:bg-raised text-[12px] text-ink text-left min-w-0"
                >
                  <Folder className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span className="truncate flex-1">{d.name}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
