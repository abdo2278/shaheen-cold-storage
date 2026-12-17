/**
 * Changing your own password from inside the app.
 *
 * The old password goes to the server, which checks it; this form never decides
 * whether it is right. On success the server has ended every other session of
 * this user and sent this one a fresh token, so nothing here signs out.
 */
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { changePassword, WeakPassword } from './api'
import { Sessions } from './Sessions'
import { PageHeader, PasswordField } from './ui'

const MIN_LENGTH = 10

export function AccountPassword() {
  const { t } = useTranslation()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<'mismatch' | 'wrongCurrent' | 'weak' | 'network' | 'tooMany' | null>(null)
  const [broken, setBroken] = useState<string[]>([])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError(null)
    setBroken([])
    setDone(false)
    if (next !== again) {
      setError('mismatch')
      return
    }
    setBusy(true)
    try {
      await changePassword(current, next)
      setCurrent('')
      setNext('')
      setAgain('')
      setDone(true)
    } catch (problem) {
      if (problem instanceof WeakPassword) {
        setBroken(problem.reasons)
        setError('weak')
      } else {
        const code = problem instanceof Error ? problem.message.toUpperCase() : ''
        setError(code.includes('INVALID') ? 'wrongCurrent' : code.includes('TOO_MANY') ? 'tooMany' : 'network')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="screen">
      <PageHeader title={t('account.title')} sub={t('account.sub')} />
      <form className="panel panel-body account-form" onSubmit={(event) => void submit(event)}>
        <PasswordField
          id="acct-current"
          label={t('account.current')}
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
          required
        />
        <PasswordField
          id="acct-next"
          label={t('account.next')}
          value={next}
          onChange={setNext}
          autoComplete="new-password"
          required
        />
        <PasswordField
          id="acct-again"
          label={t('account.confirm')}
          value={again}
          onChange={setAgain}
          autoComplete="new-password"
          required
        />
        <div className="pw-rules">
          <div className="pw-rules-title">{t('forcePw.rulesTitle')}</div>
          <ul>
            <li className={next.length === 0 ? 'pw-rule' : next.length >= MIN_LENGTH ? 'pw-rule is-ok' : 'pw-rule is-bad'}>
              <span className="pw-rule-mark" aria-hidden="true">
                {next.length >= MIN_LENGTH ? '✓' : '•'}
              </span>
              {t('forcePw.ruleLength')}
            </li>
            <li className="pw-rule">
              <span className="pw-rule-mark" aria-hidden="true">•</span>
              {t('forcePw.ruleUsername')}
            </li>
            <li className="pw-rule">
              <span className="pw-rule-mark" aria-hidden="true">•</span>
              {t('forcePw.ruleCommon')}
            </li>
          </ul>
        </div>
        {error !== null && (
          <div className="error-state" role="alert">
            <div className="error-title">{t('forcePw.errorTitle')}</div>
            <p className="muted">{t(`account.${error}`)}</p>
            {broken.length > 0 && <p className="inline-note" dir="ltr">{broken.join(' · ')}</p>}
          </div>
        )}
        {done && (
          <p className="notice" role="status">
            {t('account.done')}
          </p>
        )}
        <button type="submit" className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'} disabled={busy}>
          {busy ? t('account.busy') : t('account.submit')}
        </button>
      </form>
      <Sessions />
    </div>
  )
}
