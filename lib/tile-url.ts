// Old exports and the edit dialog may contain an address without a scheme.
export function tileUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value || /[\u0000-\u001f]/.test(value)) return null
  const hasHost = /^(?:localhost|[\w-]+(?:\.[\w-]+)+)(?::\d+)?(?:[/?#]|$)/i.test(value)
  try {
    const url = new URL(hasHost ? `https://${value}` : value)
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) return url.href
  } catch {
    // Let the user correct a broken bookmark without navigating away.
  }
  return null
}
