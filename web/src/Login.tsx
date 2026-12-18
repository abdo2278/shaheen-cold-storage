/**
 * The sign-in screen. It is the only screen that talks to /auth/login, and the
 * only one that renders before there is a session.
 */
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { LangToggle } from './LangToggle'
import { ApiError, login, PasswordChangeRequired, type Me } from './api'
import { Button, Field, PasswordField, TextInput, formatDateTime } from './ui'

/**
 * What the server said about a lockout: until when, and after how many failures.
 * A 423 from an older server carries no count, so both halves are optional and
 * the screen falls back to the plain sentence when the time is missing.
 */
type LockDetails = { until: string | null; attempts: number | null }

export function Login({
  onSignedIn,
  onMustChange,
  notice,
}: {
  onSignedIn: (session: Me) => void
  /** The account has a temporary password: the caller shows the change screen. */
  onMustChange: (username: string, currentPassword: string) => void
  notice?: string
}) {
  const { t } = useTranslation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'invalid' | 'locked' | 'server' | 'network' | null>(null)
  const [lock, setLock] = useState<LockDetails | null>(null)
  const [requestId, setRequestId] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    setLock(null)
    try {
      onSignedIn(await login(username.trim(), password))
    } catch (problem) {
      if (problem instanceof PasswordChangeRequired) {
        onMustChange(username.trim(), password)
        return
      }
      /* Say what actually happened. Only a request that never reached the server
         is a network problem: a 500 or a 403 used to be described as one too, and
         that sends the storekeeper to check a connection that is fine. */
      setRequestId('')
      if (problem instanceof ApiError) {
        if (problem.status === 401) setError('invalid')
        else if (problem.code === 'ACCOUNT_LOCKED' || problem.status === 423 || problem.status === 429) {
          const details = problem.details as { lockedUntil?: unknown; attempts?: unknown } | null
          const until = typeof details?.lockedUntil === 'string' ? details.lockedUntil : null
          setLock({
            until: until !== null && !Number.isNaN(Date.parse(until)) ? until : null,
            attempts: typeof details?.attempts === 'number' ? details.attempts : null,
          })
          setError('locked')
        }
        else {
          setError('server')
          setRequestId(String((problem.details as { requestId?: unknown } | null)?.requestId ?? ''))
        }
      } else if (problem instanceof TypeError) setError('network')
      else setError('server')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={(event) => void submit(event)}>
        <div className="login-brand">
          <span className="brand-mark">ش</span>
          <div>
            {/* The product name, because the person signing in may hold links to
                more than one of these and the tile alone does not say which. */}
            <div className="login-app-name">{t('app.name')}</div>
            <div className="login-title">{t('login.title')}</div>
            <p className="login-sub">{t('login.sub')}</p>
          </div>
        </div>

        <Field id="login-username" label={t('login.username')} required>
          {(control) => (
            <TextInput
              {...control}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              dir="ltr"
            />
          )}
        </Field>

        <PasswordField
          id="login-password"
          label={t('login.password')}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          required
        />

        {notice && !error && (
          <p className="login-notice" role="status">
            {notice}
          </p>
        )}

        {error && (
          <div className="error-state" role="alert">
            <div className="error-title">{error === 'locked' ? t('login.lockedTitle') : t('login.errorTitle')}</div>
            {error === 'locked' ? (
              <>
                {/* The exact minute, not "try again in fifteen minutes": the lock
                    may have been set fourteen minutes ago. */}
                <p className="muted">
                  {lock?.until !== null && lock?.until !== undefined
                    ? t('login.lockedUntil', { time: formatDateTime(lock.until) })
                    : t('login.locked')}
                </p>
                {lock?.attempts !== null && lock?.attempts !== undefined && (
                  <p className="muted">{t('login.lockedAttempts', { count: lock.attempts })}</p>
                )}
                <p className="muted">{t('login.lockedHelp')}</p>
              </>
            ) : (
              <p className="muted">{t(`login.${error}`)}</p>
            )}
            {error === 'server' && requestId !== '' && (
              <p className="muted" dir="ltr">
                {requestId}
              </p>
            )}
          </div>
        )}

        <Button type="submit" variant="primary" loading={busy}>
          {busy ? t('login.busy') : t('login.submit')}
        </Button>
        <div className="login-lang">
          <LangToggle />
        </div>
      </form>
    </div>
  )
}
