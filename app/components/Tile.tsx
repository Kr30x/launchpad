'use client'

import { useState, useRef, useEffect } from 'react'
import { useDrag, useDrop } from 'react-dnd'
import type { TileData } from '@/lib/layout'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FolderTileContent, FolderOverlay, DragItem } from './FolderTile'
import { Plus } from 'lucide-react'
import { tileUrl } from '@/lib/tile-url'

const HOVER_DELAY = 700 // ms to hover over a folder before dropping inside

interface TileProps {
  tile: TileData
  index: number
  moveTile: (dragIndex: number, hoverIndex: number) => void
  updateTile: (updatedTile: TileData) => void
  deleteTile: (id: string) => void
  // Present when this tile lives on the main grid
  moveTileIntoFolder?: (sourceTilePosition: number, folderId: string) => void
  moveFromFolderToMainGrid?: (tileId: string, folderId: string) => void
  // Present when this tile lives inside a folder
  parentFolderId?: string
  onMoveToMainGrid?: (tileId: string) => void
}

export default function Tile({
  tile, index, moveTile, updateTile, deleteTile,
  moveTileIntoFolder, moveFromFolderToMainGrid,
  parentFolderId, onMoveToMainGrid,
}: TileProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editedTile, setEditedTile] = useState(tile)
  const [isFolderOpen, setIsFolderOpen] = useState(false)

  // Hover-into-folder state
  const [hoverReady, setHoverReady] = useState(false)
  const hoverReadyRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const ref = useRef<HTMLDivElement>(null)
  const isFolder = tile.type === 'folder'

  const [{ handlerId, isOver }, drop] = useDrop<DragItem, object, { handlerId: string | symbol | null; isOver: boolean }>({
    accept: 'tile',
    collect: monitor => ({ handlerId: monitor.getHandlerId(), isOver: !!monitor.isOver() }),
    drop(item) {
      // Tile came from a folder → move to main grid
      if (item.parentFolderId && moveFromFolderToMainGrid) {
        moveFromFolderToMainGrid(item.id, item.parentFolderId)
        return {}
      }
      // Hover long enough over a folder → move inside
      if (isFolder && hoverReadyRef.current && moveTileIntoFolder) {
        moveTileIntoFolder(item.index, tile.id)
        return {}
      }
      // Default swap
      if (item.index !== index) moveTile(item.index, index)
      return {}
    },
  })

  // Start / cancel the folder-hover timer
  useEffect(() => {
    if (isOver && isFolder) {
      timerRef.current = setTimeout(() => {
        hoverReadyRef.current = true
        setHoverReady(true)
      }, HOVER_DELAY)
    } else {
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = null
      hoverReadyRef.current = false
      setHoverReady(false)
    }
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [isOver, isFolder])

  const [{ isDragging: isCurrentlyDragging }, drag] = useDrag({
    type: 'tile',
    item: () => ({ id: tile.id, index, parentFolderId }),
    // If dragged from inside a folder and released on NO target → move to main grid
    end: (_item, monitor) => {
      if (parentFolderId && !monitor.didDrop()) {
        onMoveToMainGrid?.(tile.id)
      }
    },
    collect: monitor => ({ isDragging: monitor.isDragging() }),
  })

  drag(drop(ref))

  const href = isFolder ? null : tileUrl(tile.url)
  const edit = () => {
    setEditedTile(tile)
    setIsEditing(true)
  }

  const handleSave = () => {
    updateTile({ ...editedTile, url: isFolder ? '' : tileUrl(editedTile.url)!, position: tile.position })
    setIsEditing(false)
  }

  // Unified scale (avoids Tailwind hover conflict with inline transform)
  const [mouseOver, setMouseOver] = useState(false)
  const getScale = () => {
    if (isCurrentlyDragging) return 0.95
    if (isFolder && isOver) return hoverReady ? 1.14 : 1.06
    if (mouseOver) return 1.03
    return 1
  }

  return (
    <>
      <div
        ref={ref}
        onMouseEnter={() => setMouseOver(true)}
        onMouseLeave={() => setMouseOver(false)}
        style={{
          backgroundColor: tile.backgroundColor || (isFolder ? '#2563eb' : 'white'),
          transform: `scale(${getScale()})`,
          transition: 'transform 0.22s cubic-bezier(0.34,1.56,0.64,1), box-shadow 0.2s ease, opacity 0.15s ease',
        }}
        className={`group relative rounded-2xl aspect-square w-full h-full
          shadow-[0_2px_12px_rgba(0,0,0,0.25)]
          ${mouseOver && !isCurrentlyDragging ? 'shadow-[0_4px_24px_rgba(0,0,0,0.35)]' : ''}
          ${isCurrentlyDragging ? 'opacity-50' : ''}`}
        data-handler-id={handlerId}
      >
        {/* Content */}
        <div aria-hidden className="flex flex-col items-center justify-center h-full w-full select-none [container-type:inline-size]">
          {isFolder ? (
            <FolderTileContent tile={tile} />
          ) : tile.displayMode === 'icon' ? (
            tile.icon && (
              <img
                src={tile.icon}
                alt="Icon"
                className="w-4/5 h-4/5 object-contain transition-transform duration-200 group-hover:scale-105"
                draggable={false}
              />
            )
          ) : (
            <span className="text-[min(1.875rem,19cqw)] font-bold text-center w-full px-[5%] break-words leading-tight">
              {tile.text}
            </span>
          )}
        </div>

        {/* The link and the controls are siblings. The parent owns drag events. */}
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            aria-label={tile.text || href}
            className="absolute inset-0 rounded-2xl focus-visible:ring-2 focus-visible:ring-blue-500"
          />
        ) : (
          <button
            type="button"
            aria-label={isFolder ? tile.folderName || 'Folder' : 'Исправить адрес ссылки'}
            onClick={() => isFolder ? setIsFolderOpen(true) : edit()}
            className="absolute inset-0 rounded-2xl focus-visible:ring-2 focus-visible:ring-blue-500"
          />
        )}

        {/* Folder drag-hover ring */}
        {isFolder && isOver && !isCurrentlyDragging && (
          <div
            className="absolute inset-0 rounded-2xl pointer-events-none"
            style={{
              boxShadow: hoverReady
                ? '0 0 0 3px rgba(255,255,255,0.95), 0 0 0 5px rgba(255,255,255,0.25), 0 0 28px rgba(255,255,255,0.15)'
                : '0 0 0 2px rgba(255,255,255,0.55)',
              transition: 'box-shadow 0.2s ease',
            }}
          />
        )}

        {/* "Drop here" indicator */}
        {isFolder && hoverReady && (
          <div
            className="absolute inset-0 flex items-center justify-center rounded-2xl pointer-events-none"
            style={{ background: 'rgba(255,255,255,0.18)' }}
          >
            <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.85)' }}>
              <Plus className="w-5 h-5 text-blue-600" />
            </div>
          </div>
        )}

        {/* macOS-style control dots */}
        <div className="absolute top-2 left-2 flex gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200 pointer-events-none [&>button]:pointer-events-auto">
          <button
            aria-label="Удалить"
            onClick={e => { e.preventDefault(); e.stopPropagation(); deleteTile(tile.id) }}
            className="w-3 h-3 rounded-full bg-[#FF5F57] hover:bg-[#FF4A47] transition-colors shadow-sm flex items-center justify-center group/btn"
          >
            <span className="opacity-0 group-hover/btn:opacity-100 text-[8px] text-[#800000]">×</span>
          </button>
          <button
            aria-label="Изменить"
            onClick={edit}
            className="w-3 h-3 rounded-full bg-[#FFBD2E] hover:bg-[#FFB214] transition-colors shadow-sm flex items-center justify-center group/btn"
          >
            <span className="opacity-0 group-hover/btn:opacity-100 text-[8px] text-[#805B17]">●</span>
          </button>
        </div>
      </div>

      {/* Folder overlay */}
      {isFolder && (
        <FolderOverlay
          tile={tile}
          isOpen={isFolderOpen}
          onClose={() => setIsFolderOpen(false)}
          updateTile={updateTile}
          onMoveToMainGrid={(tileId) => moveFromFolderToMainGrid?.(tileId, tile.id)}
        />
      )}

      {/* Edit dialog */}
      <Dialog open={isEditing} onOpenChange={setIsEditing}>
        <DialogContent className="max-w-md w-full">
          <DialogHeader>
            <DialogTitle>{isFolder ? 'Edit Folder' : 'Edit Tile'}</DialogTitle>
          </DialogHeader>
          <div className="p-4 space-y-4">
            {isFolder ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5 uppercase tracking-wide">Folder Name</label>
                  <Input
                    value={editedTile.folderName || ''}
                    onChange={e => setEditedTile({ ...editedTile, folderName: e.target.value })}
                    placeholder="My Folder"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5 uppercase tracking-wide">Background Color</label>
                  <Input
                    type="color"
                    value={editedTile.backgroundColor || '#2563eb'}
                    onChange={e => setEditedTile({ ...editedTile, backgroundColor: e.target.value })}
                    className="h-10 cursor-pointer"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5 uppercase tracking-wide">URL</label>
                  <Input
                    inputMode="url"
                    value={editedTile.url}
                    onChange={e => setEditedTile({ ...editedTile, url: e.target.value })}
                    placeholder="https://..."
                  />
                  {!tileUrl(editedTile.url) && <p className="mt-1 text-sm text-red-600">Проверьте адрес ссылки.</p>}
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5 uppercase tracking-wide">Display Mode</label>
                  <div className="flex gap-2 p-1 bg-gray-100 rounded-lg">
                    {(['icon', 'text'] as const).map(mode => (
                      <button
                        key={mode}
                        onClick={() => setEditedTile({ ...editedTile, displayMode: mode })}
                        className={`flex-1 py-1.5 rounded-md text-sm font-medium capitalize transition-all duration-150
                          ${editedTile.displayMode === mode ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
                {editedTile.displayMode === 'icon' ? (
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1.5 uppercase tracking-wide">Icon URL</label>
                    <Input value={editedTile.icon} onChange={e => setEditedTile({ ...editedTile, icon: e.target.value })} placeholder="/icons/example.png" />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1.5 uppercase tracking-wide">Display Text</label>
                    <Input value={editedTile.text || ''} onChange={e => setEditedTile({ ...editedTile, text: e.target.value })} placeholder="Text" />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5 uppercase tracking-wide">Background Color</label>
                  <Input type="color" value={editedTile.backgroundColor || '#ffffff'} onChange={e => setEditedTile({ ...editedTile, backgroundColor: e.target.value })} className="h-10 cursor-pointer" />
                </div>
                {editedTile.icon && editedTile.displayMode === 'icon' && (
                  <div className="h-24 rounded-xl flex items-center justify-center" style={{ backgroundColor: editedTile.backgroundColor }}>
                    <img src={editedTile.icon} alt="Preview" className="h-16 w-16 object-contain" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                  </div>
                )}
              </>
            )}
            <div className="flex justify-end pt-2">
              <Button disabled={!isFolder && !tileUrl(editedTile.url)} onClick={handleSave} className="bg-gray-900 hover:bg-gray-800 text-white px-5">Save Changes</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
