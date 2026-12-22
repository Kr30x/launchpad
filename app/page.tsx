'use client'

import { useState, useEffect, useRef } from 'react'
import Tile from './components/Tile'
import { DndProvider, useDrop } from 'react-dnd'
import { HTML5Backend } from 'react-dnd-html5-backend'
import { Plus, Download, Upload, Moon, Sun, FileJson, HardDrive } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import AddTileForm from './components/AddTileForm'
import { Button } from '@/components/ui/button'
import { encodeLayout, FOLDER_SIZE, GRID_SIZE, type TileData } from '@/lib/layout'
import { useLaunchpad } from './useLaunchpad'

interface EmptySlotProps {
  index: number
  dark: boolean
  onDrop: (dragIndex: number, dropIndex: number) => void
  onClick: (index: number) => void
  moveFromFolderToMainGrid: (tileId: string, folderId: string) => void
}

type DragItem = { index: number; id: string; parentFolderId?: string }

const EmptySlot = ({ index, dark, onDrop, onClick, moveFromFolderToMainGrid }: EmptySlotProps) => {
  const [{ isOver }, drop] = useDrop({
    accept: 'tile',
    drop: (item: DragItem) => {
      if (item.parentFolderId) {
        moveFromFolderToMainGrid(item.id, item.parentFolderId)
      } else {
        onDrop(item.index, index)
      }
      return {}
    },
    collect: monitor => ({
      isOver: !!monitor.isOver(),
    }),
  })

  return (
    <div
      ref={drop as unknown as React.RefObject<HTMLDivElement>}
      onClick={() => onClick(index)}
      className={`rounded-2xl aspect-square flex items-center justify-center group cursor-pointer transition-all duration-200 border
        ${dark
          ? isOver ? 'bg-white/10 border-white/25' : 'bg-white/[0.04] border-white/[0.07] hover:bg-white/[0.09] hover:border-white/15'
          : isOver ? 'bg-black/8 border-black/20'  : 'bg-black/[0.03] border-black/[0.07] hover:bg-black/[0.06] hover:border-black/15'
        }`}
    >
      <Plus className={`h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity duration-200 ${dark ? 'text-white/30' : 'text-black/25'}`} />
    </div>
  )
}

export default function Home() {
  const {
    tiles, setTiles, dark, setDark, file, pending, busy, saving, error, warning,
    hasPicker, connect, disconnect, importLayout, ready,
  } = useLaunchpad()
  const [settings, setSettings] = useState(false)
  const toolbarButton = dark
    ? 'text-white/70 hover:text-white hover:bg-white/10 border border-white/10'
    : 'text-black/60 hover:text-black hover:bg-black/5 border border-black/10'
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [selectedPosition, setSelectedPosition] = useState<number | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  // Keep --launchpad-tile CSS variable in sync with the real tile size
  useEffect(() => {
    const update = () => {
      if (!gridRef.current) return
      const w = gridRef.current.offsetWidth
      const tileSize = Math.round((w - 5 * 16) / 6) // 6 cols, gap-4 = 16px
      document.documentElement.style.setProperty('--launchpad-tile', `${tileSize}px`)
    }
    update()
    const ro = new ResizeObserver(update)
    if (gridRef.current) ro.observe(gridRef.current)
    return () => ro.disconnect()
  }, [])

  const handleAddTile = (newTile: Omit<TileData, 'id' | 'position'>) => {
    if (selectedPosition !== null) {
      setTiles([...tiles, {
        ...newTile,
        id: Date.now().toString(),
        position: selectedPosition
      }])
      setIsDialogOpen(false)
      setSelectedPosition(null)
    }
  }

  const handleSlotClick = (position: number) => {
    setSelectedPosition(position)
    setIsDialogOpen(true)
  }

  const moveTile = (dragIndex: number, hoverIndex: number) => {
    console.log('Moving tile from', dragIndex, 'to', hoverIndex)

    setTiles(prevTiles => {
      const newTiles = [...prevTiles]
      const dragTileIndex = newTiles.findIndex(t => t.position === dragIndex)
      const hoverTileIndex = newTiles.findIndex(t => t.position === hoverIndex)

      if (dragTileIndex !== -1) {
        if (hoverTileIndex !== -1) {
          // Swap positions
          const dragTile = { ...newTiles[dragTileIndex] }
          const hoverTile = { ...newTiles[hoverTileIndex] }

          // Create new objects with swapped positions
          newTiles[dragTileIndex] = {
            ...hoverTile,
            position: dragIndex
          }

          newTiles[hoverTileIndex] = {
            ...dragTile,
            position: hoverIndex
          }

          console.log('Swapped positions in array')
        } else {
          // Moving to empty slot
          newTiles[dragTileIndex] = {
            ...newTiles[dragTileIndex],
            position: hoverIndex
          }
          console.log('Moved to empty position in array')
        }
      }

      return newTiles
    })
  }

  const updateTile = (updatedTile: TileData) => {
    setTiles(tiles.map(tile => tile.id === updatedTile.id ? updatedTile : tile))
  }

  const deleteTile = (id: string) => {
    setTiles(tiles.filter(tile => tile.id !== id))
  }

  const moveTileIntoFolder = (sourceTilePosition: number, folderId: string) => {
    setTiles(prevTiles => {
      const sourceIdx = prevTiles.findIndex(t => t.position === sourceTilePosition)
      const folderIdx = prevTiles.findIndex(t => t.id === folderId)
      if (sourceIdx === -1 || folderIdx === -1) return prevTiles

      const sourceTile = prevTiles[sourceIdx]
      const folder = prevTiles[folderIdx]
      if (sourceTile.type === 'folder' || (folder.folderTiles?.length ?? 0) >= FOLDER_SIZE) return prevTiles

      // First free slot inside the folder
      const used = new Set((folder.folderTiles || []).map(t => t.position))
      let slot = 0
      while (used.has(slot)) slot++

      const updatedFolder: TileData = {
        ...folder,
        folderTiles: [...(folder.folderTiles || []), { ...sourceTile, position: slot }],
      }

      return prevTiles
        .filter((_, i) => i !== sourceIdx)
        .map(t => t.id === folderId ? updatedFolder : t)
    })
  }

  const moveFromFolderToMainGrid = (tileId: string, folderId: string) => {
    setTiles(prevTiles => {
      const folder = prevTiles.find(t => t.id === folderId)
      if (!folder) return prevTiles
      const tileInFolder = (folder.folderTiles || []).find(t => t.id === tileId)
      if (!tileInFolder) return prevTiles

      // First free position on main grid
      const usedPositions = new Set(prevTiles.map(t => t.position))
      let freePos = 0
      while (usedPositions.has(freePos)) freePos++
      if (freePos >= GRID_SIZE) return prevTiles

      const updatedFolder: TileData = {
        ...folder,
        folderTiles: (folder.folderTiles || []).filter(t => t.id !== tileId),
      }
      const tileForMain: TileData = { ...tileInFolder, position: freePos }

      return prevTiles
        .map(t => t.id === folderId ? updatedFolder : t)
        .concat(tileForMain)
    })
  }

  const handleExport = () => {
    const dataStr = encodeLayout({ tiles, dark })
    const dataBlob = new Blob([dataStr], { type: 'application/json' })
    const url = URL.createObjectURL(dataBlob)
    const link = document.createElement('a')
    link.href = url
    link.download = `launchpad-settings-${new Date().toISOString().split('T')[0]}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const openFile = async (action: 'open' | 'create' | 'resume') => {
    if (await connect(action)) setSettings(false)
  }

  const slots = Array(GRID_SIZE).fill(null).map((_, index) => {
    // Safe access to tile with optional chaining
    const tile = tiles.find(t => t?.position === index)

    return (
      <div key={`slot-${index}`} className="w-full h-full">
        {tile ? (
          <Tile
            key={tile.id}
            index={index}
            tile={tile}
            moveTile={moveTile}
            updateTile={updateTile}
            deleteTile={deleteTile}
            moveTileIntoFolder={moveTileIntoFolder}
            moveFromFolderToMainGrid={moveFromFolderToMainGrid}
          />
        ) : (
          <EmptySlot
            index={index}
            dark={dark}
            onDrop={(dragIndex, dropIndex) => moveTile(dragIndex, dropIndex)}
            onClick={handleSlotClick}
            moveFromFolderToMainGrid={moveFromFolderToMainGrid}
          />
        )}
      </div>
    )
  })

  return (
    <DndProvider backend={HTML5Backend}>
      <main
        className="flex min-h-screen justify-center items-center py-16 transition-colors duration-300"
        style={{ backgroundColor: dark ? '#000000' : '#ffffff' }}
      >
        <div className="absolute top-4 right-4 left-4 z-10 flex flex-wrap justify-end gap-2 pointer-events-none [&>*]:pointer-events-auto">
          <Button
            onClick={() => setDark(d => !d)}
            disabled={!ready || busy}
            variant="ghost"
            size="sm"
            aria-label={dark ? 'Светлая тема' : 'Тёмная тема'}
            className={toolbarButton}
          >
            {dark ? <Sun /> : <Moon />}
          </Button>
          <Dialog open={settings} onOpenChange={setSettings}>
            <DialogTrigger asChild>
              <Button variant="ghost" size="sm" className={toolbarButton} disabled={busy || saving}>
                <HardDrive />
                <span className="max-w-36 truncate">
                  {saving ? 'Сохраняю…' : pending ? 'Подключить файл' : file?.handle.name ?? 'Файл'}
                </span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-sm rounded-2xl">
              <DialogHeader>
                <DialogTitle>Файл раскладки</DialogTitle>
                <DialogDescription className="break-words">
                  {file ? <>Плитки, папки и тема автоматически сохраняются в <strong>{file.handle.name}</strong>.</>
                    : pending ? <>Разрешите доступ к <strong>{pending.name}</strong>, чтобы продолжить.</>
                    : hasPicker ? 'Выберите файл на компьютере для автосохранения плиток, папок и темы. Раскладка в браузере останется прежней.'
                    : 'Этот браузер не поддерживает автосохранение в файл. Скачайте JSON через «Экспорт» и восстановите его через «Импорт».'}
                </DialogDescription>
              </DialogHeader>
              {pending && <Button disabled={busy} onClick={() => openFile('resume')}>Разрешить доступ</Button>}
              {hasPicker && ready &&
                <Button disabled={busy} onClick={() => openFile('create')}><FileJson />Сохранить как…</Button>}
              {hasPicker && <Button variant="outline" disabled={busy} onClick={() => openFile('open')}>Открыть файл…</Button>}
              {(file || pending) && (
                <Button variant="ghost" disabled={busy} onClick={async () => {
                  if (await disconnect()) setSettings(false)
                }}>Вернуться к раскладке браузера</Button>
              )}
              {(warning || error) && <p role="alert" className="text-sm text-red-700">{warning || error}</p>}
            </DialogContent>
          </Dialog>
          <Button onClick={handleExport} disabled={!ready || busy} variant="ghost" size="sm" className={toolbarButton}>
            <Download /> Экспорт
          </Button>
          <Button onClick={() => fileInputRef.current?.click()} disabled={busy || saving || !!pending} variant="ghost" size="sm" className={toolbarButton}>
            <Upload /> Импорт
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={event => {
              const input = event.target.files?.[0]
              event.target.value = ''
              if (input) void importLayout(input)
            }}
            className="hidden"
          />
        </div>

        {!settings && (pending || error || warning) && (
          <button
            onClick={() => setSettings(true)}
            disabled={busy || saving}
            className="fixed bottom-4 z-20 max-w-[90vw] rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-950 shadow-md"
          >
            <span role="alert">{error || warning || 'Разрешите доступ к файлу раскладки'}</span>
          </button>
        )}

        <div ref={gridRef} inert={busy} className="grid grid-cols-6 gap-4 max-w-[min(64rem,max(32rem,calc(100svh-8rem)))] mx-auto w-3/5">
          {ready && slots}
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogContent className="max-w-md w-full p-0 overflow-hidden">
            <DialogTitle className="sr-only">Add New Tile</DialogTitle>
            <AddTileForm addTile={handleAddTile} />
          </DialogContent>
        </Dialog>
      </main>
    </DndProvider>
  )
}

