/**
 * The three short forms of a chamber: a new one, a new name, and stop or restore.
 *
 * They are short on purpose: a chamber is a code, a name and a place in the order,
 * and everything else about it is what it holds.
 */
import { useTranslation } from 'react-i18next'
import { Button } from '../ui'
import type { ChambersState } from './types'

export function AddChamberForm({ s }: { s: ChambersState }) {
  const { t } = useTranslation()
  const { list } = s
  const { draftCode, setDraftCode, draftName, setDraftName, problem, busy, submitAdd, setMode } = list

  return (
    <div className="panel-body">
      <h3 className="panel-title">{t('chambers.add')}</h3>
      <label className="field">
        <span>{t('chambers.form.code')}</span>
        <input
          dir="ltr"
          value={draftCode}
          onChange={(event) => setDraftCode(event.target.value)}
          placeholder="CH-11"
        />
      </label>
      <label className="field">
        <span>{t('chambers.form.name')}</span>
        <input value={draftName} onChange={(event) => setDraftName(event.target.value)} />
      </label>
      {problem && <p className="form-error">{problem}</p>}
      <div className="row-actions">
        <Button
          variant="primary"
          type="button"
          disabled={busy || draftCode.trim().length < 2 || draftName.trim().length === 0}
          onClick={() => void submitAdd()}
        >
          {t('chambers.form.save')}
        </Button>
        <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  )
}

export function RenameForm({ s }: { s: ChambersState }) {
  const { t } = useTranslation()
  const { list } = s
  const { draftName, setDraftName, problem, busy, submitRename, setMode } = list

  return (
    <>
      <label className="field">
        <span>{t('chambers.form.name')}</span>
        <input value={draftName} onChange={(event) => setDraftName(event.target.value)} />
      </label>
      {problem && <p className="form-error">{problem}</p>}
      <div className="row-actions">
        <Button variant="primary" type="button" disabled={busy} onClick={() => void submitRename()}>
          {t('chambers.form.save')}
        </Button>
        <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
          {t('common.cancel')}
        </Button>
      </div>
    </>
  )
}

export function StopForm({ s }: { s: ChambersState }) {
  const { t } = useTranslation()
  const { list } = s
  const { open, problem, busy, submitToggle, setMode } = list
  if (open === null) return null

  return (
    <>
      <p className="muted">{open.isActive ? t('chambers.stop.body') : t('chambers.start.body')}</p>
      {problem && <p className="form-error">{problem}</p>}
      <div className="row-actions">
        <button
          type="button"
          className={`btn ${open.isActive ? 'btn-danger' : 'btn-primary'}`}
          disabled={busy}
          onClick={() => void submitToggle()}
        >
          {open.isActive ? t('chambers.stop.action') : t('chambers.start.action')}
        </button>
        <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
          {t('common.cancel')}
        </Button>
      </div>
    </>
  )
}
