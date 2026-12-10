/**
 * Settings: the catalogue the server publishes, with its type and its bounds.
 *
 * The screen does not know what a setting means beyond that: a number gets a
 * number field with the catalogue's own min and max, an enum gets its own
 * choices, a boolean gets a checkbox, and a locked setting is shown but not
 * editable. Every save is one PATCH and the row says who changed it last.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  fetchCompanyLogo,
  fetchResetScope,
  fetchSettings,
  me,
  resetEverything,
  updateSetting,
  uploadCompanyLogo,
  type SettingRow,
} from './api'
import { ErrorState, ForbiddenNotice, PageHeader, Skeleton, useAsync } from './ui'

export function Settings() {
  const { t } = useTranslation()
  const load = useCallback(() => fetchSettings(), [])
  const settings = useAsync(load)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [savedKey, setSavedKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // The logo is the one setting that is a picture, so it gets its own card: a
  // preview of what the header band will carry, and one button to replace it.
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [logoNote, setLogoNote] = useState<string | null>(null)
  const [logoBusy, setLogoBusy] = useState(false)

  const loadLogo = useCallback(() => {
    void fetchCompanyLogo()
      .then((blob) => {
        setLogoUrl(blob === null ? null : URL.createObjectURL(blob))
      })
      .catch(() => setLogoUrl(null))
  }, [])

  useEffect(() => {
    loadLogo()
  }, [loadLogo])

  async function upload(file: File) {
    setLogoBusy(true)
    setLogoNote(null)
    try {
      if (file.size > 2 * 1024 * 1024) {
        setLogoNote(t('settings.company.tooBig'))
        return
      }
      await uploadCompanyLogo(file)
      setLogoNote(t('settings.company.uploaded'))
      loadLogo()
    } catch {
      setLogoNote(t('settings.company.failed'))
    } finally {
      setLogoBusy(false)
    }
  }

  useEffect(() => {
    if (!savedKey) return
    const timer = window.setTimeout(() => setSavedKey(null), 2000)
    return () => window.clearTimeout(timer)
  }, [savedKey])

  function valueOf(row: SettingRow): string {
    const raw = draft[row.key]
    if (raw !== undefined) return raw
    return String(row.value)
  }

  async function save(row: SettingRow) {
    const raw = valueOf(row)
    const value: unknown =
      row.type === 'number' ? Number(raw) : row.type === 'boolean' ? raw === 'true' : raw
    setBusyKey(row.key)
    setError(null)
    try {
      await updateSetting(row.key, value)
      setSavedKey(row.key)
      setDraft((current) => {
        const next = { ...current }
        delete next[row.key]
        return next
      })
      settings.reload()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem))
    } finally {
      setBusyKey(null)
    }
  }

  // The catalogue's description is English and arrives from the server, so the
  // label comes from the Arabic dictionary by the row's own key; a key with no
  // entry falls back to the description instead of showing a blank cell.
  function labelOf(row: SettingRow): string {
    return t(`settings.items.${row.key.replaceAll('.', '__')}.label`, {
      defaultValue: row.description ?? row.key,
    })
  }

  function hintOf(row: SettingRow): string {
    return t(`settings.items.${row.key.replaceAll('.', '__')}.hint`, { defaultValue: '' })
  }

  if (settings.forbidden) return <ForbiddenNotice />

  const rows = settings.data ?? []

  return (
    <div className="page">
      <PageHeader
        title={t('settings.title')}
        sub={t('settings.sub', { count: rows.length })}
      />

      {settings.loading && <Skeleton rows={3} />}
      {settings.error && <ErrorState title={t('settings.error')} body={settings.error} onRetry={settings.reload} />}
      {error && <ErrorState title={t('settings.error')} body={error} />}

      <section className="panel">
        <div className="panel-body" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <div
            style={{
              width: 96,
              height: 96,
              flex: 'none',
              borderRadius: 12,
              background: '#0a2233',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            {logoUrl === null ? (
              <span style={{ color: '#a9bccd', fontSize: 11, padding: 8, textAlign: 'center' }}>
                {t('settings.company.none')}
              </span>
            ) : (
              <img src={logoUrl} alt="" style={{ maxWidth: '82%', maxHeight: '82%', background: '#fff', borderRadius: 6 }} />
            )}
          </div>
          <div style={{ minWidth: 220, flex: 1 }}>
            <div style={{ fontWeight: 600 }}>{t('settings.company.title')}</div>
            <div className="inline-note">{t('settings.company.hint')}</div>
            {logoNote !== null && <div className="inline-note">{logoNote}</div>}
          </div>
          <label className={logoBusy ? 'btn btn-primary is-busy' : 'btn btn-ghost'} style={{ cursor: 'pointer' }}>
            {t('settings.company.upload')}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file !== undefined) void upload(file)
                event.target.value = ''
              }}
            />
          </label>
        </div>
      </section>

      {!settings.loading && rows.length > 0 && (
        <section className="panel">
          <table className="data-table">
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} style={{ cursor: 'default' }}>
                  <td style={{ width: 340 }}>
                    <div style={{ fontWeight: 600 }}>{labelOf(row)}</div>
                    {hintOf(row) !== '' && <div className="inline-note">{hintOf(row)}</div>}
                    <div
                      className="inline-note"
                      dir="ltr"
                      style={{ display: 'inline-block', fontFamily: 'ui-monospace, monospace', fontSize: 11 }}
                    >
                      {row.key}
                    </div>
                    {row.updatedByName && (
                      <div className="inline-note">
                        {t('settings.updatedBy', { name: row.updatedByName })}
                      </div>
                    )}
                  </td>
                  <td>
                    {row.locked ? (
                      <span className="pill">{t('settings.locked')}</span>
                    ) : row.type === 'boolean' ? (
                      <select
                        className="tap-input"
                        value={valueOf(row)}
                        onChange={(event) => setDraft((current) => ({ ...current, [row.key]: event.target.value }))}
                        style={{ fontSize: 14, minWidth: 120, maxWidth: 200 }}
                      >
                        <option value="true">{t('settings.yes')}</option>
                        <option value="false">{t('settings.no')}</option>
                      </select>
                    ) : row.type === 'enum' && row.values ? (
                      <select
                        className="tap-input"
                        value={valueOf(row)}
                        onChange={(event) => setDraft((current) => ({ ...current, [row.key]: event.target.value }))}
                        style={{ fontSize: 14, minWidth: 120, maxWidth: 200 }}
                      >
                        {row.values.map((choice) => (
                          <option key={choice} value={choice}>
                            {t(`settings.choice.${choice}`, { defaultValue: choice })}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="tap-input"
                        type={row.type === 'number' ? 'number' : 'text'}
                        min={row.min ?? undefined}
                        max={row.max ?? undefined}
                        value={valueOf(row)}
                        onChange={(event) => setDraft((current) => ({ ...current, [row.key]: event.target.value }))}
                        dir={row.type === 'number' ? 'ltr' : undefined}
                        style={{ fontSize: 14, maxWidth: 200 }}
                      />
                    )}
                  </td>
                  <td style={{ width: 150, textAlign: 'end' }}>
                    {!row.locked && (
                      <button
                        type="button"
                        className={busyKey === row.key ? 'btn btn-primary is-busy' : 'btn btn-ghost'}
                        disabled={busyKey === row.key}
                        onClick={() => void save(row)}
                      >
                        {savedKey === row.key ? `\u2713 ${t('settings.saved')}` : t('settings.save')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <ResetPanel />
    </div>
  )
}

/**
 * The reset card. It is drawn only for an account the server says may reset, but
 * that is the courtesy: the endpoint checks the capability and the password
 * itself, so a storekeeper who calls it is refused whether or not this card is
 * on his screen.
 *
 * Two steps, on purpose. The first press opens the password field; nothing is
 * deleted until the server has checked that password against this account.
 */
function ResetPanel() {
  const { t } = useTranslation()
  const who = useAsync(useCallback(() => me(), []))
  const [scope, setScope] = useState<{ tables: string[]; kept: string[] } | null>(null)
  const [armed, setArmed] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const allowed = who.data?.capabilities?.includes('settings.reset') === true

  useEffect(() => {
    if (!allowed) return
    void fetchResetScope()
      .then(setScope)
      .catch(() => setScope(null))
  }, [allowed])

  if (!allowed) return null

  async function send() {
    setBusy(true)
    setProblem(null)
    try {
      const result = await resetEverything(password)
      setDone(result.dumpPath)
      setArmed(false)
      setPassword('')
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel" style={{ borderColor: '#b42318' }}>
      <div className="panel-body">
        <h3 style={{ margin: 0, color: '#b42318' }}>{t('settings.reset.title')}</h3>
        <p className="inline-note" style={{ marginTop: 8 }}>{t('settings.reset.body')}</p>
        <p className="inline-note">{t('settings.reset.keeps')}</p>
        {scope !== null && (
          <p className="inline-note" dir="auto">
            {t('settings.reset.counts', { tables: scope.tables.length })}
          </p>
        )}

        {done !== null ? (
          <p style={{ marginTop: 12 }}>
            {t('settings.reset.done')}{' '}
            <span dir="ltr" style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>{done}</span>
          </p>
        ) : !armed ? (
          <button type="button" className="btn btn-danger" style={{ marginTop: 12 }} onClick={() => setArmed(true)}>
            {t('settings.reset.press')}
          </button>
        ) : (
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label className="field" style={{ maxWidth: 260 }}>
              <span>{t('settings.reset.password')}</span>
              <input
                className="tap-input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy || password === ''}
              onClick={() => void send()}
            >
              {busy ? t('settings.reset.working') : t('settings.reset.confirm')}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => { setArmed(false); setPassword('') }}>
              {t('settings.reset.cancel')}
            </button>
          </div>
        )}
        {problem !== null && <p style={{ color: '#b42318', marginTop: 8 }}>{problem}</p>}
      </div>
    </section>
  )
}
