/**
 * The forced change-password screen. An account made by the admin starts with a
 * temporary password; the server takes nothing else from it until it is changed.
 * On success every session ends, so the screen signs in again with the new one.
 */
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { changePassword, login, WeakPassword, type Me } from './api'

const MIN_LENGTH = 10

export function ChangePassword({
  username,
  initialCurrent,
  onSignedIn,
  onBack,
}: {
  username: string | null
  initialCurrent: string
  onSignedIn: (session: Me) => void
  /** Back to the sign-in screen; the flag says the password was changed. */
  onBack: (changed: boolean) => void
}) {
  const { t } = useTranslation()
  const [current, setCurrent] = useState(initialCurrent)
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'mismatch' | 'wrongCurrent' | 'weak' | 'network' | null>(null)
  const [broken, setBroken] = useState<string[]>([])

  const lengthOk = next.length >= MIN_LENGTH
  const hint = (rule: 'length' | 'username' | 'common' | 'same') => {
    // After the server answered, mark the rules it named; before, only the length is known.
    if (rule === 'length') return next.length > 0 ? (lengthOk ? 'ok' : 'bad') : ''
    if (broken.length === 0) return ''
    const word = { username: 'username', common: 'common', same: 'same as the current' }[rule]
    return broken.some((reason) => reason.includes(word)) ? 'bad' : 'ok'
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError(null)
    setBroken([])
    if (next !== again) {
      setError('mismatch')
      return
    }
    setBusy(true)
    try {
      await changePassword(current, next)
      if (username) {
        try {
          onSignedIn(await login(username, next))
          return
        } catch {
          // Signing in again failed for some reason; the sign-in screen can retry.
        }
      }
      onBack(true)
    } catch (problem) {
      if (problem instanceof WeakPassword) {
        setBroken(problem.reasons)
        setError('weak')
      } else {
        const code = problem instanceof Error ? problem.message.toUpperCase() : ''
        setError(code.includes('INVALID') ? 'wrongCurrent' : 'network')
      }
    } finally {
      setBusy(false)
    }
  }

  const rule = (key: 'length' | 'username' | 'common' | 'same', label: string) => {
    const state = hint(key)
    return (
      <li className={state ? `pw-rule is-${state}` : 'pw-rule'}>
        <span className="pw-rule-mark" aria-hidden="true">
          {state === 'ok' ? '✓' : state === 'bad' ? '✕' : '•'}
        </span>
        {label}
      </li>
    )
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={(event) => void submit(event)}>
        <div className="login-brand">
          <span className="brand-mark">ش</span>
          <div>
            <div className="login-title">{t('forcePw.title')}</div>
            <p className="login-sub">{t('forcePw.sub')}</p>
          </div>
        </div>

        <label className="field">
          <span>{t('forcePw.current')}</span>
          <input
            type="password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            autoComplete="current-password"
            dir="ltr"
            required
          />
        </label>

        <label className="field">
          <span>{t('forcePw.next')}</span>
          <input
            type="password"
            value={next}
            onChange={(event) => setNext(event.target.value)}
            autoComplete="new-password"
            dir="ltr"
            required
          />
        </label>

        <label className="field">
          <span>{t('forcePw.confirm')}</span>
          <input
            type="password"
            value={again}
            onChange={(event) => setAgain(event.target.value)}
            autoComplete="new-password"
            dir="ltr"
            required
          />
        </label>

        <div className="pw-rules">
          <div className="pw-rules-title">{t('forcePw.rulesTitle')}</div>
          <ul>
            {rule('length', t('forcePw.ruleLength'))}
            {rule('username', t('forcePw.ruleUsername'))}
            {rule('common', t('forcePw.ruleCommon'))}
            {rule('same', t('forcePw.ruleSame'))}
          </ul>
        </div>

        {error && (
          <div className="error-state" role="alert">
            <div className="error-title">{t('forcePw.errorTitle')}</div>
            <p className="muted">{t(`forcePw.${error}`)}</p>
          </div>
        )}

        <button type="submit" className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'} disabled={busy}>
          {busy ? t('forcePw.busy') : t('forcePw.submit')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => onBack(false)} disabled={busy}>
          {t('forcePw.cancel')}
        </button>
      </form>
    </div>
  )
}
