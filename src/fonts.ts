import tildeUrl from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url'

/**
 * VT323 draws `~` as a small raised mark that reads like an accent. This face supplies only the
 * tilde, from JetBrains Mono scaled to VT323's cell, and sits first in the font stacks.
 */
export const TILDE_FAMILY = 'VT Tilde'

let loading: Promise<void> | null = null

export function loadTildeFont(): Promise<void> {
  if (loading) return loading
  loading = (async () => {
    if (typeof FontFace !== 'function' || !document.fonts) return
    const face = new FontFace(TILDE_FAMILY, `url(${tildeUrl})`, { unicodeRange: 'U+007E', sizeAdjust: '80%' } as FontFaceDescriptors)
    document.fonts.add(face)
    await face.load()
  })().catch(() => undefined)
  return loading
}
