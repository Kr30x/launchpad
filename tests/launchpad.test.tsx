import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DndProvider } from 'react-dnd'
import { HTML5Backend } from 'react-dnd-html5-backend'
import Tile from '../app/components/Tile'
import { encodeLayout, layoutFile, parseLayout, type TileData } from '../lib/layout'

const link: TileData = { id: '1', position: 0, url: 'https://example.org/a?b=1', icon: '', displayMode: 'text', text: 'Example' }
const folder: TileData = { ...link, type: 'folder', id: '2', position: 1, url: '', folderName: 'Demo', folderTiles: [link] }
const layout = { tiles: [folder], dark: false }

function render(tile: TileData) {
  return renderToStaticMarkup(
    <DndProvider backend={HTML5Backend}>
      <Tile tile={tile} index={tile.position} moveTile={() => {}} updateTile={() => {}} deleteTile={() => {}} />
    </DndProvider>
  )
}

test('bookmarks are native links with independent edit and delete buttons', () => {
  const markup = render(link)
  const anchor = markup.match(/<a [^>]+>.*?<\/a>/)?.[0]
  assert.ok(anchor)
  assert.ok(anchor.includes('href="' + link.url + '"'))
  assert.match(anchor, /target="_blank"/)
  assert.match(anchor, /rel="noopener noreferrer"/)
  assert.doesNotMatch(anchor, /<button/)
  assert.match(render({ ...link, url: 'example.org', displayMode: 'icon' }), /href="https:\/\/example.org\/"/)
  assert.doesNotMatch(render(folder), /<a /)
  assert.doesNotMatch(render({ ...link, url: 'javascript:void(0)' }), /<a /)
})

test('old exports retain theme and folders, new exports restore both', () => {
  assert.deepEqual(parseLayout(JSON.stringify(layout.tiles), false), layout)
  assert.deepEqual(parseLayout(encodeLayout(layout), true), layout)
  for (const value of [[link, link], [{ ...folder, folderTiles: [null] }], { ...layout, version: 2 }]) {
    assert.throws(() => parseLayout(JSON.stringify(value), true))
  }
})

test('saves run in order, protect external edits and recover after errors', async () => {
  let disk = ''
  let writing = false
  let fail = false
  const handle = {
    getFile: async () => new File([disk], 'layout.json'),
    async createWritable() {
      assert.equal(writing, false)
      writing = true
      let buffer = ''
      return {
        async write(data: string) {
          if (fail) throw new Error('disk full')
          buffer = data
        },
        async close() { disk = buffer; writing = false },
        async abort() { writing = false },
      }
    },
  } as unknown as FileSystemFileHandle
  const file = layoutFile(handle, disk)
  const updated = { ...layout, dark: true }
  await Promise.all([file.save(layout), file.save(updated)])
  assert.deepEqual(parseLayout(disk, false), updated)
  fail = true
  await assert.rejects(file.save(layout), /disk full/)
  assert.deepEqual(parseLayout(disk, false), updated)
  fail = false
  await file.save(layout)
  assert.deepEqual(parseLayout(disk, true), layout)
  disk = 'external edit'
  await assert.rejects(file.save(updated), /Файл изменился/)
  assert.equal(disk, 'external edit')
  assert.equal(writing, false)
})
