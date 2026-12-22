import { readFileSync } from 'node:fs'
import { parseLayout, type TileData } from '../lib/layout'
import { tileUrl } from '../lib/tile-url'

const path = process.argv[2]
if (!path) {
  console.error('Укажите путь к JSON-файлу Launchpad.')
  process.exitCode = 2
} else {
  try {
    const source = readFileSync(path, 'utf8')
    const { tiles, dark } = parseLayout(source, true)
    const totals = { links: 0, folders: 0, invalidLinks: 0 }
    function count(items: TileData[]) {
      for (const tile of items) {
        if (tile.type === 'folder') {
          totals.folders++
          count(tile.folderTiles ?? [])
        } else {
          totals.links++
          if (!tileUrl(tile.url)) totals.invalidLinks++
        }
      }
    }
    count(tiles)
    const theme = source.trimStart().startsWith('[') ? 'unchanged' : dark ? 'dark' : 'light'
    console.log(JSON.stringify({ ...totals, theme }))
    if (totals.invalidLinks) process.exitCode = 1
  } catch {
    // Don't print raw JSON, URLs, paths or filenames from parsing errors.
    console.error('Не удалось прочитать файл или структура раскладки некорректна.')
    process.exitCode = 1
  }
}
