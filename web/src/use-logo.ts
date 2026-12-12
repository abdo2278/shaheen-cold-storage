/**
 * The company's own mark, as something an <img> can point at.
 *
 * The logo is a setting, not a constant: the owner uploads it in الإعدادات, every
 * printed page carries it, and the app header wears it too (2026-12-12: he asked
 * why his emblem appeared on the permit but the header still showed the app's own
 * tile). The bytes are fetched once per page and turned into an object URL, which
 * is revoked when the component goes away.
 *
 * The upload screen fires LOGO_CHANGED after a successful upload, so the header
 * swaps without a reload: without it the new mark only appeared the next time the
 * app was opened, which reads as "the upload did nothing".
 */
import { useEffect, useState } from 'react'
import { fetchCompanyLogo } from './api'

export const LOGO_CHANGED = 'shaheen:logo-changed'

/** Call after a logo is uploaded or removed, so every screen picks it up. */
export function announceLogoChanged(): void {
  window.dispatchEvent(new Event(LOGO_CHANGED))
}

/** The uploaded logo as an object URL, or null when the company has none yet. */
export function useCompanyLogo(enabled = true): string | null {
  const [url, setUrl] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const bump = () => setVersion((value) => value + 1)
    window.addEventListener(LOGO_CHANGED, bump)
    return () => window.removeEventListener(LOGO_CHANGED, bump)
  }, [])

  useEffect(() => {
    if (!enabled) return
    let live = true
    let made: string | null = null
    fetchCompanyLogo()
      .then((blob) => {
        if (!live || blob === null) return
        made = URL.createObjectURL(blob)
        setUrl(made)
      })
      .catch(() => {
        /* no logo, or no permission to read it: the app's own mark stays */
      })
    return () => {
      live = false
      if (made !== null) URL.revokeObjectURL(made)
    }
  }, [enabled, version])

  return url
}
