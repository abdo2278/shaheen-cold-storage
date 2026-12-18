/**
 * Who is signed in, and the skin the interface wears.
 *
 * The session is restored once, before anything else is drawn: the access token
 * this tab is already holding first (it is the session he is in the middle of),
 * then the refresh cookie if that token is gone. The order matters and was
 * learned the hard way: asking the server first threw away a good token whenever
 * the refresh failed, and the sign-in screen appeared over a live session
 * (2026-12-12).
 *
 * `forced` is the account that still carries its temporary password. The username
 * is only known when this tab signed in; after a reload it is null and the screen
 * sends the person back to sign in once the password is changed.
 */
import { useEffect, useState } from 'react'
import { MOCKS_ENABLED, PasswordChangeRequired, getAccessToken, isMock, me, refreshSession, type Me } from '../api'

export type Skin = 'light' | 'dark'

const SKIN_KEY = 'shaheen.skin'

/** The light/dark switch, remembered per browser and defaulting to the system. */
export function useSkin(): [Skin, () => void] {
  const [skin, setSkin] = useState<Skin>(() => {
    const saved = window.localStorage.getItem(SKIN_KEY)
    if (saved === 'dark' || saved === 'light') return saved
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })

  useEffect(() => {
    document.documentElement.dataset.skin = skin
    window.localStorage.setItem(SKIN_KEY, skin)
  }, [skin])

  return [skin, () => setSkin((current) => (current === 'dark' ? 'light' : 'dark'))]
}

export interface ForcedPassword {
  username: string | null
  current: string
}

export interface SessionState {
  session: Me | null
  setSession: (session: Me | null) => void
  /** True until the first restore has answered: the shell draws its splash. */
  booting: boolean
  /** Set while the account still has its temporary password. */
  forced: ForcedPassword | null
  setForced: (forced: ForcedPassword | null) => void
}

export function useSession(): SessionState {
  const [session, setSession] = useState<Me | null>(null)
  const [booting, setBooting] = useState(true)
  const [forced, setForced] = useState<ForcedPassword | null>(() =>
    new URLSearchParams(window.location.search).has('forced') ? { username: 'demo', current: '' } : null,
  )

  useEffect(() => {
    let live = true
    async function restore() {
      try {
        if (MOCKS_ENABLED && isMock()) {
          const demo = await me()
          if (live && !new URLSearchParams(window.location.search).has('forced')) setSession(demo)
          return
        }
        if (getAccessToken()) {
          const current = await me().catch((problem) => {
            if (problem instanceof PasswordChangeRequired && live) setForced({ username: null, current: '' })
            return null
          })
          if (current !== null) {
            if (live) setSession(current)
            return
          }
        }
        const refreshed = await refreshSession().catch((problem) => {
          if (problem instanceof PasswordChangeRequired && live) setForced({ username: null, current: '' })
          return null
        })
        if (refreshed && live) setSession(refreshed)
      } finally {
        if (live) setBooting(false)
      }
    }
    void restore()
    return () => {
      live = false
    }
  }, [])

  return { session, setSession, booting, forced, setForced }
}
