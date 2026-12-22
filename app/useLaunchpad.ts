'use client'

import { useEffect, useRef, useState } from 'react'
import { fileAccess, rememberedFile, type LayoutHandle } from '@/lib/file-access'
import { layoutFile, parseLayout, type Layout, type TileData } from '@/lib/layout'

const writeAccess = { mode: 'readwrite' } as const
const invalidFile = 'Не удалось прочитать раскладку. Проверьте файл и доступ к нему.'
const rememberWarning = 'При следующем запуске файл потребуется открыть заново.'

function browserLayout() {
  return parseLayout(localStorage.getItem('launchpadTiles') ?? '[]', localStorage.getItem('launchpadDark') !== 'false')
}

export function useLaunchpad() {
  const [tiles, setTiles] = useState<TileData[]>([])
  const [dark, setDark] = useState(true)
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')
  const [file, setFile] = useState<ReturnType<typeof layoutFile> | null>(null)
  const [pending, setPending] = useState<LayoutHandle>()
  const [hasPicker, setHasPicker] = useState(false)
  const [ready, setReady] = useState(false)
  const loaded = useRef<Layout | null>(null)

  function load(layout: Layout, target: typeof file) {
    loaded.current = layout
    setReady(true)
    setTiles(layout.tiles)
    setDark(layout.dark)
    setFile(target)
    setPending(undefined)
    setError('')
  }

  useEffect(() => {
    let cancelled = false
    async function init() {
      const supported = !!fileAccess()
      setHasPicker(supported)
      const handle = supported ? await rememberedFile().catch(() => undefined) : undefined
      if (cancelled) return
      if (handle) {
        try {
          if (await handle.queryPermission(writeAccess) === 'granted') {
            const source = await (await handle.getFile()).text()
            if (!cancelled) load(parseLayout(source, true), layoutFile(handle, source))
            return
          }
        } catch {
          if (!cancelled) setError(invalidFile)
        }
        if (!cancelled) setPending(handle)
        return
      }
      try {
        load(browserLayout(), null)
      } catch {
        setError('Не удалось прочитать данные браузера. Исходная раскладка сохранена без изменений.')
      }
    }
    init().finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const last = loaded.current
    if (!last || (last.tiles === tiles && last.dark === dark)) return
    const layout = { tiles, dark }
    loaded.current = layout
    if (!file) {
      try {
        if (last.tiles !== tiles) localStorage.setItem('launchpadTiles', JSON.stringify(tiles))
        if (last.dark !== dark) localStorage.setItem('launchpadDark', String(dark))
        setError('')
      } catch {
        setError('Браузер не сохранил изменения. Скачайте копию раскладки.')
      }
      return
    }
    setSaving(true)
    file.save(layout).then(() => {
      if (loaded.current === layout) setError('')
    }).catch(reason => {
      if (loaded.current === layout) setError(reason?.name === 'Error' ? reason.message :
        'Изменения не записаны. Сохраните копию или проверьте доступ к файлу.')
    }).finally(() => {
      if (loaded.current === layout) setSaving(false)
    })
  }, [tiles, dark, file])

  useEffect(() => {
    if (!saving && !(error && ready)) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saving, error, ready])

  async function connect(action: 'open' | 'create' | 'resume') {
    const picker = fileAccess()
    if (!picker) return
    setBusy(true)
    try {
      const creating = action === 'create'
      const handle = action === 'resume' ? pending! : creating ? await picker.create() : await picker.open()
      if (await handle.requestPermission(writeAccess) !== 'granted') {
        setWarning('Для автосохранения нужен доступ на чтение и запись.')
        return
      }
      const source = await (await handle.getFile()).text()
      const target = layoutFile(handle, source)
      const layout = creating ? { tiles, dark } : parseLayout(source, dark)
      if (creating) {
        if (source && !window.confirm('Заменить содержимое выбранного файла текущей раскладкой?')) return
        await target.save(layout)
      } else if (loaded.current && error && !window.confirm('Открыть файл и отбросить несохранённые изменения?')) {
        return
      }
      load(layout, target)
      setWarning('')
      await rememberedFile(handle).catch(() => setWarning(rememberWarning))
      return true
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
        setWarning(action === 'create' ? 'Не удалось записать файл. Выберите другой файл.' : invalidFile)
      }
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    if (error && loaded.current && !window.confirm('Вернуться к данным браузера и отбросить несохранённые изменения?')) return
    setBusy(true)
    try {
      const original = browserLayout()
      await rememberedFile(null)
      load(original, null)
      setWarning('')
      return true
    } catch {
      setWarning('Не удалось вернуться к раскладке браузера.')
    } finally {
      setBusy(false)
    }
  }

  async function importLayout(input: File) {
    setBusy(true)
    try {
      const layout = parseLayout(await input.text(), dark)
      if (file && !window.confirm('Заменить раскладку в подключённом файле данными из импорта?')) return
      if (!loaded.current) {
        if (!window.confirm('Заменить нечитаемую раскладку браузера данными из импорта?')) return
        loaded.current = { tiles, dark }
        setReady(true)
      }
      setTiles(layout.tiles)
      setDark(layout.dark)
      setWarning('')
    } catch {
      setWarning(invalidFile)
    } finally {
      setBusy(false)
    }
  }

  return { tiles, setTiles, dark, setDark, file, pending, busy, saving, error, warning,
    hasPicker, connect, disconnect, importLayout, ready }
}
