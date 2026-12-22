// The picker and permission methods are not in the project's TypeScript DOM library.
export interface LayoutHandle extends FileSystemFileHandle {
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
}

const options = {
  types: [{ description: 'Launchpad', accept: { 'application/json': ['.json'] } }],
  excludeAcceptAllOption: true,
}

type PickerWindow = Window & {
  showOpenFilePicker?: (options: typeof optionsForOpen) => Promise<LayoutHandle[]>
  showSaveFilePicker?: (settings: typeof options & { suggestedName: string }) => Promise<LayoutHandle>
}
const optionsForOpen = { ...options, multiple: false }

export function fileAccess() {
  const browser = window as PickerWindow
  if (!browser.showOpenFilePicker || !browser.showSaveFilePicker) return null
  return {
    create: () => browser.showSaveFilePicker!({ ...options, suggestedName: 'launchpad.json' }),
    open: async () => (await browser.showOpenFilePicker!(optionsForOpen))[0],
  }
}

// Persist only the reference. The layout itself lives in the selected file.
export function rememberedFile(change?: LayoutHandle | null): Promise<LayoutHandle | undefined> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('launchpad', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        const tx = db.transaction('files', change === undefined ? 'readonly' : 'readwrite')
        const store = tx.objectStore('files')
        const read = change === undefined ? store.get('layout') : null
        if (change === null) store.delete('layout')
        else if (change) store.put(change, 'layout')
        tx.oncomplete = () => resolve(read?.result)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}
