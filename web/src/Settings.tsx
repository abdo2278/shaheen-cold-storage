/**
 * Settings: the catalogue the server publishes, with its type and its bounds.
 *
 * The screen does not know what a setting means beyond that: a number gets a
 * number field with the catalogue's own min and max, an enum gets its own
 * choices, a boolean gets a checkbox, and a locked setting is shown but not
 * editable. The row says who changed it last.
 *
 * One save for the page, not one per row. Eight buttons beside eight fields
 * made him hunt for the one that belonged to the field he had just edited, and
 * a save he could not see was a save he could not trust. The bar sits at the
 * bottom, stays in reach down a long page, and says how many fields are unsaved;
 * pressing it sends a PATCH for each changed row and nothing for the rest.
 *
 * It never saves on its own. A half-typed company name that prints on a permit
 * is worse than a save he has not pressed yet.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUnsavedGuard } from './history-guards'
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
import { ApiError } from './api'
import { announceLogoChanged } from './use-logo'

export function Settings({ onOpenAccount }: { onOpenAccount?: () => void } = {}) {
  const { t } = useTranslation()
  const load = useCallback(() => fetchSettings(), [])
  const settings = useAsync(load)
  const [draft, setDraft] = useState<Record<string, string>>({})
  // Anything typed into a setting and not saved is unsaved work.
  useUnsavedGuard(Object.keys(draft).length > 0)
  const [saving, setSaving] = useState(false)
  const [savedCount, setSavedCount] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  // The logo is the one setting that is a picture, so it gets its own card: a
  // preview of what the header band will carry, and one button to replace it.
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [logoNote, setLogoNote] = useState<string | null>(null)
  // Saved and refused are different news: one is green, the other is a warning.
  const [logoOk, setLogoOk] = useState(false)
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
    setLogoOk(false)
    try {
      if (file.size > 2 * 1024 * 1024) {
        setLogoOk(false)
        setLogoNote(t('settings.company.tooBig'))
        return
      }
      await uploadCompanyLogo(file)
      setLogoOk(true)
      setLogoNote(t('settings.company.uploaded'))
      loadLogo()
      // The header wears the mark too, so it swaps without a reload.
      announceLogoChanged()
    } catch (error) {
      // The reason matters: "it did not upload" is what he already knew. A
      // refusal from the server names the size or the format; a failure that
      // never reached it is a different problem and says so.
      setLogoOk(false)
      if (error instanceof ApiError && error.code === 'FILE_TOO_LARGE') {
        setLogoNote(t('settings.company.tooBigServer'))
      } else if (error instanceof ApiError && error.code === 'VALIDATION_FAILED') {
        setLogoNote(t('settings.company.wrongType'))
      } else if (error instanceof ApiError) {
        setLogoNote(error.message)
      } else {
        setLogoNote(t('settings.company.unreachable'))
      }
    } finally {
      setLogoBusy(false)
    }
  }

  useEffect(() => {
    if (savedCount === null) return
    const timer = window.setTimeout(() => setSavedCount(null), 3000)
    return () => window.clearTimeout(timer)
  }, [savedCount])

  function valueOf(row: SettingRow): string {
    const raw = draft[row.key]
    if (raw !== undefined) return raw
    return String(row.value)
  }

  /** True when this row's draft differs from what the server last sent. */
  function isDirty(row: SettingRow): boolean {
    const raw = draft[row.key]
    return raw !== undefined && raw !== String(row.value)
  }

  /**
   * True for a setting the server stores as a number. The catalogue names these
   * `integer`, not `number`, and the screen used to test for `number` alone: the
   * save then sent the value as a string, which the server refused with a 422,
   * so no numeric setting could be saved from this screen at all (2026-12-12).
   */
  function isNumeric(row: SettingRow): boolean {
    return row.type === 'number' || row.type === 'integer'
  }

  /** A number field the server would refuse: empty, not a number, or outside its bounds. */
  function isInvalid(row: SettingRow): boolean {
    if (!isNumeric(row) || !isDirty(row)) return false
    const raw = (draft[row.key] ?? '').trim()
    if (raw === '') return true
    const value = Number(raw)
    if (!Number.isFinite(value)) return true
    if (row.min !== null && value < row.min) return true
    if (row.max !== null && value > row.max) return true
    return false
  }

  async function saveAll() {
    const changed = rows.filter((row) => !row.locked && isDirty(row))
    if (changed.length === 0) return
    setSaving(true)
    setError(null)
    const saved: string[] = []
    try {
      for (const row of changed) {
        const raw = draft[row.key]!
        const value: unknown =
          isNumeric(row) ? Number(raw) : row.type === 'boolean' ? raw === 'true' : raw
        await updateSetting(row.key, value)
        saved.push(row.key)
      }
      setSavedCount(saved.length)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem))
    } finally {
      // Whatever did save leaves the draft, so a retry sends only the rest.
      setDraft((current) => {
        const next = { ...current }
        for (const key of saved) delete next[key]
        return next
      })
      setSaving(false)
      if (saved.length > 0) settings.reload()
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

  /** The control for one row: locked notice, yes/no, choices, number or text. */
  function controlOf(row: SettingRow) {
    if (row.locked) return <span className="pill">{t('settings.locked')}</span>
    if (row.type === 'boolean') {
      return (
        <select
          className="tap-input"
          value={valueOf(row)}
          onChange={(event) => setDraft((current) => ({ ...current, [row.key]: event.target.value }))}
          style={{ fontSize: 14, minWidth: 120, maxWidth: 200 }}
        >
          <option value="true">{t('settings.yes')}</option>
          <option value="false">{t('settings.no')}</option>
        </select>
      )
    }
    if (row.type === 'enum' && row.values) {
      return (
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
      )
    }
    return (
      <input
        className="tap-input"
        type={isNumeric(row) ? 'number' : 'text'}
        min={row.min ?? undefined}
        max={row.max ?? undefined}
        value={valueOf(row)}
        onChange={(event) => setDraft((current) => ({ ...current, [row.key]: event.target.value }))}
        dir={isNumeric(row) ? 'ltr' : undefined}
        style={{ fontSize: 14, maxWidth: 200 }}
      />
    )
  }

  if (settings.forbidden) return <ForbiddenNotice />

  const rows = settings.data ?? []
  const dirty = rows.filter((row) => !row.locked && isDirty(row))
  const dirtyCount = dirty.length
  const hasInvalid = dirty.some((row) => isInvalid(row))

  return (
    <div className="page">
      <PageHeader
        title={t('settings.title')}
        sub={t('settings.sub', { count: rows.length })}
      />

      {/* Changing your own password lives here and nowhere else: it used to be a
          button at the foot of every screen, which read as part of the page it
          happened to sit on. */}
      {onOpenAccount !== undefined && (
        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">{t('settings.account.title')}</span>
          </div>
          <div
            className="panel-body"
            style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}
          >
            <p className="inline-note" style={{ margin: 0, flex: '1 1 240px' }}>
              {t('settings.account.note')}
            </p>
            <button type="button" className="btn btn-ghost" onClick={onOpenAccount}>
              {t('account.link')}
            </button>
          </div>
        </section>
      )}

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
            {logoNote !== null && (
              <div className={logoOk ? 'logo-note is-ok' : 'logo-note'}>{logoNote}</div>
            )}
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
        <section className="panel settings-tables">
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
                  <td>{controlOf(row)}</td>
                  <td style={{ width: 130, textAlign: 'end' }}>
                    {!row.locked && isDirty(row) && (
                      <span className={isInvalid(row) ? 'pill pill-off' : 'pill pill-queued'}>
                        {isInvalid(row) ? t('settings.badNumber') : t('settings.unsavedMark')}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* The same rows as cards, for a phone: the desk table has a 340px label
          column and a control beside it, which on 390 either shrinks to nothing
          or pushes the page sideways. */}
      {!settings.loading && rows.length > 0 && (
        <ul className="list-plain settings-phone">
          {rows.map((row) => (
            <li key={row.key}>
              <div className="sp-head">
                <span>{labelOf(row)}</span>
                {!row.locked && isDirty(row) && (
                  <span className={isInvalid(row) ? 'pill pill-off' : 'pill pill-queued'}>
                    {isInvalid(row) ? t('settings.badNumber') : t('settings.unsavedMark')}
                  </span>
                )}
              </div>
              {hintOf(row) !== '' && <div className="inline-note">{hintOf(row)}</div>}
              <div className="sp-control">{controlOf(row)}</div>
              <div className="sp-key" dir="ltr">
                {row.key}
              </div>
              {row.updatedByName && (
                <div className="inline-note">{t('settings.updatedBy', { name: row.updatedByName })}</div>
              )}
            </li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <div className="settings-savebar" role="region" aria-label={t('settings.saveBar')}>
          <span className="settings-savebar-note">
            {savedCount !== null && dirtyCount === 0
              ? `\u2713 ${t('settings.savedCount', { count: savedCount })}`
              : dirtyCount === 0
                ? t('settings.allSaved')
                : t('settings.unsaved', { count: dirtyCount })}
          </span>
          <button
            type="button"
            className={saving ? 'btn btn-primary is-busy' : 'btn btn-primary'}
            disabled={dirtyCount === 0 || saving || hasInvalid}
            onClick={() => void saveAll()}
          >
            {saving ? t('settings.saving') : t('settings.saveAll')}
          </button>
        </div>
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
