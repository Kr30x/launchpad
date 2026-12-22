export interface TileData {
  id: string
  type?: 'link' | 'folder'
  url: string
  icon: string
  backgroundColor?: string
  position: number
  text?: string
  displayMode: 'icon' | 'text'
  folderName?: string
  folderTiles?: TileData[]
}

export type Layout = { tiles: TileData[]; dark: boolean }
export const GRID_SIZE = 36
export const FOLDER_SIZE = 25

function readTiles(value: unknown, limit: number): TileData[] {
  if (!Array.isArray(value) || value.length > limit) throw new Error('Неверный размер сетки.')
  const positions = new Set<number>()
  const ids = new Set<string>()
  return value.map(t => {
    if (!t || typeof t.id !== 'string' || !t.id || ids.has(t.id) ||
        !Number.isInteger(t.position) || t.position < 0 || t.position >= limit || positions.has(t.position) ||
        ![undefined, 'link', 'folder'].includes(t.type) ||
        ![undefined, 'icon', 'text'].includes(t.displayMode) ||
        typeof t.url !== 'string' || (t.type !== 'folder' && !t.url.trim()) ||
        [t.text, t.icon, t.backgroundColor, t.folderName].some(v => v !== undefined && typeof v !== 'string')) {
      throw new Error('Проверьте адреса, подписи и позиции плиток.')
    }
    ids.add(t.id)
    positions.add(t.position)
    const tile = { ...t, icon: t.icon ?? '', displayMode: t.displayMode ?? 'icon' }
    if (t.type === 'folder') tile.folderTiles = readTiles(t.folderTiles ?? [], FOLDER_SIZE)
    return tile
  })
}

export function parseLayout(source: string, defaultDark: boolean): Layout {
  const value = JSON.parse(source)
  // Previous exports and launchpadTiles contain just the tile array.
  if (Array.isArray(value)) return { tiles: readTiles(value, GRID_SIZE), dark: defaultDark }
  if (value?.version !== 1 || typeof value.dark !== 'boolean') throw new Error('Нужен файл Launchpad.')
  return { tiles: readTiles(value.tiles, GRID_SIZE), dark: value.dark }
}

export function encodeLayout({ tiles, dark }: Layout) {
  return JSON.stringify({ version: 1, tiles, dark }, null, 2)
}

// Keep writes in order and don't silently overwrite edits from another tab or editor.
export function layoutFile(handle: FileSystemFileHandle, initial: string) {
  let previous = initial
  let queue = Promise.resolve()
  const save = (layout: Layout) => {
    const next = encodeLayout(layout)
    const write = async () => {
      // Exclusive mode prevents overlapping writers in browsers that support it.
      const options = { keepExistingData: false, mode: 'exclusive' }
      const stream = await handle.createWritable(options)
      try {
        if (await (await handle.getFile()).text() !== previous) {
          throw new Error('Файл изменился. Откройте его заново или сохраните раскладку в другой файл.')
        }
        await stream.write(next)
        await stream.close()
        previous = next
      } catch (error) {
        await stream.abort().catch(() => {})
        throw error
      }
    }
    const result = queue.then(write)
    queue = result.catch(() => {})
    return result
  }
  return { handle, save }
}
