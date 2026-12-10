/**
 * The idle lock: a cover over the screen, not a sign-out.
 *
 * It watches touches (pointer, key, wheel, scroll), never network traffic, and
 * when the period in الإعدادات passes it covers the app and asks for the password.
 * The app stays mounted underneath, made inert so no key reaches it, so a permit
 * half written is still there after the unlock. The server checks the password.
 * The lock is remembered in sessionStorage so a page reload is not a way past it.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { confirmPassword } from './api'
import { hasWork, LOCK_FLAG, shouldLock } from './idle-lock'
import { PasswordField } from './ui'

const CHECK_EVERY_MS = 5_000

function setInert(on: boolean) {
  const root = document.getElementById('root')
  if (root === null) return
  if (on) root.setAttribute('inert', '')
  else root.removeAttribute('inert')
  root.setAttribute('aria-hidden', on ? 'true' : 'false')
}

export function IdleLock({ minutes, onSignOut }: { minutes: number; onSignOut: () => void }) {
  const { t } = useTranslation()
  const [locked, setLocked] = useState(() => window.sessionStorage.getItem(LOCK_FLAG) === '1')
  const last = useRef(Date.now())
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'wrong' | 'tooMany' | 'network' | null>(null)

  const lock = useCallback(() => {
    window.sessionStorage.setItem(LOCK_FLAG, '1')
    setLocked(true)
  }, [])

  useEffect(() => {
    if (locked) return
    const touch = () => {
      last.current = Date.now()
    }
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll', 'focusin']
    for (const name of events) window.addEventListener(name, touch, { passive: true, capture: true })
    const timer = window.setInterval(() => {
      if (shouldLock({ now: Date.now(), lastActivity: last.current, periodMinutes: minutes, busy: hasWork() })) lock()
    }, CHECK_EVERY_MS)
    return () => {
      for (const name of events) window.removeEventListener(name, touch, { capture: true })
      window.clearInterval(timer)
    }
  }, [locked, minutes, lock])

  useEffect(() => {
    setInert(locked)
    return () => setInert(false)
  }, [locked])

  async function unlock(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await confirmPassword(password)
      if (result === 'ok') {
        window.sessionStorage.removeItem(LOCK_FLAG)
        setPassword('')
        last.current = Date.now()
        setLocked(false)
      } else if (result === 'expired') {
        window.sessionStorage.removeItem(LOCK_FLAG)
        onSignOut()
      } else {
        setError(result === 'many' ? 'tooMany' : 'wrong')
      }
    } catch {
      setError('network')
    } finally {
      setBusy(false)
    }
  }

  if (!locked) return null
  return createPortal(
    <div className="idle-lock" role="dialog" aria-modal="true" aria-labelledby="idle-lock-title">
      <form className="login-card" onSubmit={(event) => void unlock(event)}>
        <div className="login-brand">
          <span className="brand-mark">ش</span>
          <div>
            <div className="login-title" id="idle-lock-title">
              {t('idleLock.title')}
            </div>
            <p className="login-sub">{t('idleLock.sub')}</p>
          </div>
        </div>
        <PasswordField
          id="idle-password"
          label={t('idleLock.password')}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          required
        />
        {error !== null && (
          <div className="error-state" role="alert">
            <p className="muted">{t(`idleLock.${error}`)}</p>
          </div>
        )}
        <button type="submit" className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'} disabled={busy}>
          {busy ? t('idleLock.busy') : t('idleLock.unlock')}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            window.sessionStorage.removeItem(LOCK_FLAG)
            onSignOut()
          }}
        >
          {t('idleLock.logout')}
        </button>
      </form>
    </div>,
    document.body,
  )
}
