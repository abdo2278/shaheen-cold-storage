/**
 * The two things the shell asks the browser: is this a desk or a phone, and is
 * there a network.
 *
 * Both are media queries the app already keys its layout on, kept here so the
 * breakpoint is written once (`900px`, the same one tokens.css documents).
 */
import { useEffect, useState } from 'react'

/** The desk layout is the wide one; the phone layout is everything narrower. */
export function useIsDesk(): boolean {
  const [desk, setDesk] = useState(() => window.matchMedia('(min-width: 900px)').matches)
  useEffect(() => {
    const query = window.matchMedia('(min-width: 900px)')
    const update = () => setDesk(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return desk
}

export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}

/**
 * What the queue holds for a dispatch the screen just recorded. 'sent' means the
 * item left the queue because the server took it; nothing else is a success.
 */
