/**
 * Where this account is signed in.
 *
 * One row per session (a refresh-token family): what the device called itself,
 * when the session started, when it was last used, and a button that ends it.
 * The label is read from the User-Agent the browser already sends, because the
 * app has no device name to ask for and a made-up one would be worse than none.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchSessions, logout, revokeSession, type SessionRow } from './api'
import { formatDateTime } from './ui'

/** "Chrome · Android" out of a User-Agent, or null when it says nothing useful. */
function deviceLabel(agent: string | null): string | null {
  if (agent === null || agent === '') return null
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /OPR\//.test(agent)
      ? 'Opera'
      : /Chrome\//.test(agent)
        ? 'Chrome'
        : /Firefox\//.test(agent)
          ? 'Firefox'
          : /Safari\//.test(agent)
            ? 'Safari'
            : null
  const system = /Android/.test(agent)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(agent)
      ? 'iOS'
      : /Windows/.test(agent)
        ? 'Windows'
        : /Macintosh|Mac OS X/.test(agent)
          ? 'macOS'
          : /Linux/.test(agent)
            ? 'Linux'
            : null
  const parts = [browser, system].filter((part): part is string => part !== null)
  if (parts.length === 0) return agent.slice(0, 40)
  return parts.join(' · ')
}

export function Sessions() {
  const { t } = useTranslation()
  const [rows, setRows] = useState<SessionRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const result = await fetchSessions()
      setRows(result.sessions)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function end(session: SessionRow) {
    if (busyId !== null) return
    setBusyId(session.id)
    try {
      const result = await revokeSession(session.id)
      if (result.current) {
        // The session this screen is running on is over: drop the token and go
        // back to the sign-in screen rather than sit on a dead session.
        await logout()
        window.location.reload()
        return
      }
      await load()
    } catch {
      setFailed(true)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="panel panel-body account-sessions">
      <h2 className="panel-title">{t('sessions.title')}</h2>
      <p className="inline-note">{t('sessions.sub')}</p>
      {failed && (
        <p className="inline-note" role="alert">
          {t('sessions.failed')}
        </p>
      )}
      {rows === null && !failed && <p className="inline-note">{t('sessions.loading')}</p>}
      {rows !== null && rows.length === 0 && <p className="inline-note">{t('sessions.empty')}</p>}
      {rows !== null && rows.length > 0 && (
        <ul className="list-plain sessions-list">
          {rows.map((session) => (
            <li key={session.id} className="sessions-row">
              <div className="ci-main">
                <span>{deviceLabel(session.userAgent) ?? t('sessions.unknownDevice')}</span>
                {session.current && (
                  <span className="pill-role role-admin" style={{ marginInlineStart: 8 }}>
                    {t('sessions.current')}
                  </span>
                )}
              </div>
              <dl>
                <dt>{t('sessions.started')}</dt>
                <dd>{formatDateTime(session.createdAt)}</dd>
                <dt>{t('sessions.lastUsed')}</dt>
                <dd>{formatDateTime(session.lastUsedAt)}</dd>
              </dl>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busyId !== null}
                onClick={() => void end(session)}
              >
                {busyId === session.id ? t('sessions.ending') : t('sessions.end')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
