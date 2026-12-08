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
import { fetchSettings, updateSetting, type SettingRow } from './api'
import { ErrorState, ForbiddenNotice, PageHeader, Skeleton, useAsync } from './ui'

export function Settings() {
  const { t } = useTranslation()
  const load = useCallback(() => fetchSettings(), [])
  const settings = useAsync(load)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [savedKey, setSavedKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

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

  function labelOf(row: SettingRow): string {
    const known: Record<string, string> = {
      'company.name': t('settings.label.companyName'),
      'approval.carton_threshold': t('settings.label.cartonThreshold'),
    }
    return known[row.key] ?? row.description ?? row.key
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

      {!settings.loading && rows.length > 0 && (
        <section className="panel">
          <table className="data-table">
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} style={{ cursor: 'default' }}>
                  <td style={{ width: 340 }}>
                    <div style={{ fontWeight: 600 }}>{labelOf(row)}</div>
                    {row.description && row.description !== labelOf(row) && (
                      <div className="inline-note">{row.description}</div>
                    )}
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
                        style={{ fontSize: 14, minWidth: 120 }}
                      >
                        <option value="true">true</option>
                        <option value="false">false</option>
                      </select>
                    ) : row.type === 'enum' && row.values ? (
                      <select
                        className="tap-input"
                        value={valueOf(row)}
                        onChange={(event) => setDraft((current) => ({ ...current, [row.key]: event.target.value }))}
                        style={{ fontSize: 14, minWidth: 120 }}
                      >
                        {row.values.map((choice) => (
                          <option key={choice} value={choice}>
                            {choice}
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
                        style={{ fontSize: 14 }}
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
    </div>
  )
}
