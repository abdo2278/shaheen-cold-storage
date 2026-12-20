/**
 * One permit, as the drawer reads it: the header facts, what was refused or
 * undone, the note, the lines, and the two actions that finish the document.
 *
 * The header never invents one value for a document that has several lines: it
 * reads the permit's own date, says both directions when the lines disagree, and
 * names the storekeeper most of the lines came from with the others beside it.
 */
import { useTranslation } from 'react-i18next'
import { PermitAttachments } from './PermitAttachments'
import type { DestinationRecord } from '../api'
import { Button, ConfirmDialog, DateField, Pill, ScrollBox, formatDate, formatQty, roleName } from '../ui'
import { clearUnsavedGuards } from '../history-guards'
import { isReversed, permitDateLabel, statusTone } from './helpers'
import { PermitLineForm } from './PermitLineForm'
import { PermitLinesTable } from './PermitLinesTable'
import type { PermitDetail } from './usePermitDetail'

export function PermitDetailPanel({
  permit,
  canWrite,
  canDecide,
  canReverse,
  destinations,
  batchesError,
}: {
  permit: PermitDetail
  canWrite: boolean
  canDecide: boolean
  canReverse: boolean
  destinations: DestinationRecord[]
  batchesError: boolean
}) {
  const { t } = useTranslation()
  const {
    detail,
    close,
    closeNow,
    confirmingClose,
    cancelClose,
    busy,
    problem,
    printing,
    print,
    share,
    noteDraft,
    setNoteDraft,
    saveNote,
    rejecting,
    setRejecting,
    rejectReason,
    setRejectReason,
    confirmReject,
    editing,
    setEditing,
    editNo,
    setEditNo,
    editDate,
    setEditDate,
    editDestinationId,
    setEditDestinationId,
    editReceiver,
    setEditReceiver,
    startEdit,
    saveEdit,
    deleting,
    setDeleting,
    confirmDelete,
    reversing,
    setReversing,
    reverseReason,
    setReverseReason,
    confirmReverse,
    sendPermit,
  } = permit
  if (detail === null) return null

  return (
    <>
      {/* Closing is a way out, so it asks the same question the shell asks when the
          address moves: the note or the corrected header on screen is his typing. */}
      <ConfirmDialog
        open={confirmingClose}
        title={t('permits.unsaved.title')}
        body={t('permits.unsaved.body')}
        confirmLabel={t('permits.unsaved.leave')}
        danger
        onConfirm={() => {
          clearUnsavedGuards()
          closeNow()
        }}
        onCancel={cancelClose}
      />
      <div className="panel-head">
        <span className="panel-title" dir="ltr">
          {detail.permit.permitNo}
        </span>
        <Pill tone={statusTone(detail.permit.status)}>{t(`permits.status.${detail.permit.status}`)}</Pill>
        {isReversed(detail.permit) && <Pill tone="bad">{t('permits.reversed.pill')}</Pill>}
        {/* The drawer had no way out of its own: Back returned the address to the
            list and left the document open beside it (owner's bug list, 2026-12-18). */}
        <Button variant="ghost" size="sm" type="button" onClick={close}>
          {t('permits.detail.close')}
        </Button>
      </div>
      <div className="panel-body">
        {editing && (
          <div className="permit-edit">
            <h3 className="sub-title">{t('permits.edit.title')}</h3>
            <label className="field">
              <span>{t('permits.col.number')}</span>
              <input dir="ltr" value={editNo} onChange={(event) => setEditNo(event.target.value)} />
            </label>
            <label className="field">
              <span>{t('permits.form.date')}</span>
              <DateField value={editDate} onChange={setEditDate} />
            </label>
            <label className="field">
              <span>{t('permits.form.destination')}</span>
              <select value={editDestinationId} onChange={(event) => setEditDestinationId(event.target.value)}>
                <option value="">{t('permits.form.destinationNone')}</option>
                {destinations.map((destination) => (
                  <option key={destination.id} value={destination.id}>
                    {destination.nameAr}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('permits.form.receiver')}</span>
              <input value={editReceiver} onChange={(event) => setEditReceiver(event.target.value)} />
            </label>
            <span className="inline-note">{t('permits.edit.hint')}</span>
            {problem !== null && <p className="form-error">{problem}</p>}
            <div className="row-actions">
              <Button variant="primary" type="button" disabled={busy} onClick={() => void saveEdit()}>
                {t('permits.edit.save')}
              </Button>
              <Button variant="ghost" type="button" disabled={busy} onClick={() => setEditing(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        )}
        {!editing && (
          <dl className="kv">
            <div>
              <dt>{t('permits.col.date')}</dt>
              <dd dir="ltr">{permitDateLabel(detail.permit)}</dd>
            </div>
            <div>
              <dt>{t('permits.col.direction')}</dt>
              <dd>{permit.directionLabel(detail.permit)}</dd>
            </div>
            <div>
              <dt>{t('permits.col.storekeeper')}</dt>
              <dd>
                {roleName(t, detail.permit.storekeepers[0] ?? detail.permit.storekeeperName ?? '—')}
                {detail.permit.storekeepers.length > 1 && (
                  <span className="inline-note">
                    {' '}
                    {t('permits.alsoNamed', {
                      names: detail.permit.storekeepers.slice(1).join('، '),
                    })}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>{t('permits.col.destination')}</dt>
              <dd>{detail.permit.destinationName ?? '—'}</dd>
            </div>
            <div>
              <dt>{t('permits.col.receiver')}</dt>
              <dd>{detail.permit.receiverName ?? '—'}</dd>
            </div>
            <div>
              <dt>{t('permits.col.lines')}</dt>
              <dd>
                {t('permits.col.lineCount', { count: detail.permit.lineCount })} ·{' '}
                <span dir="ltr">{formatQty(detail.permit.qtyTotal)}</span>
              </dd>
            </div>
          </dl>
        )}

        {detail.permit.status === 'rejected' && (
          <div className="permit-reason" role="note">
            <strong>{t('permits.rejection.title')}</strong>
            <p>{detail.permit.decisionReason ?? t('permits.rejection.none')}</p>
            {detail.permit.decidedByName != null && (
              <span className="inline-note">
                {t('permits.rejection.by', { name: detail.permit.decidedByName })}
                {detail.permit.decidedAt != null && (
                  <>
                    {' · '}
                    <span dir="ltr">{formatDate(detail.permit.decidedAt.slice(0, 10))}</span>
                  </>
                )}
              </span>
            )}
          </div>
        )}

        {canDecide && (detail.permit.status === 'pending' || detail.permit.status === 'conflict') && (
          <div className="permit-reject">
            {!rejecting ? (
              <Button variant="ghost" size="sm" type="button" disabled={busy} onClick={() => setRejecting(true)}>
                {t('permits.reject.button')}
              </Button>
            ) : (
              <>
                <label className="field">
                  <span>{t('permits.reject.title')}</span>
                  <textarea
                    rows={3}
                    maxLength={500}
                    autoFocus
                    value={rejectReason}
                    onChange={(event) => setRejectReason(event.target.value)}
                  />
                  <span className="inline-note">{t('permits.reject.hint')}</span>
                </label>
                <div className="row">
                  <Button
                    variant="primary"
                    size="sm"
                    type="button"
                    disabled={busy || rejectReason.trim().length < 3}
                    onClick={() => void confirmReject()}
                  >
                    {t('permits.reject.confirm')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRejecting(false)
                      setRejectReason('')
                    }}
                  >
                    {t('permits.reject.cancel')}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {/* What was undone after the decision. A permit keeps its own status,
            because it was approved; the reversal is read from the ledger, so this
            note cannot disagree with the stock. */}
        {(detail.permit.reversedLines ?? 0) > 0 && (
          <div className="permit-reason" role="note">
            <strong>{t('permits.reversed.title')}</strong>
            <p>
              {t('permits.reversed.body', {
                reversed: detail.permit.reversedLines,
                total: detail.permit.lineCount,
              })}
            </p>
            {detail.permit.reversalReason != null && <p>{detail.permit.reversalReason}</p>}
            <span className="inline-note">
              {detail.permit.reversedBy != null &&
                t('permits.reversed.by', { name: roleName(t, detail.permit.reversedBy) })}
              {detail.permit.reversedAt != null && (
                <>
                  {' · '}
                  <span dir="ltr">{formatDate(detail.permit.reversedAt.slice(0, 10))}</span>
                </>
              )}
            </span>
          </div>
        )}

        {/* Correcting the document itself: the header while it is open, and the
            removal of a draft the ledger never saw. Both are refused by the
            server for anything that was decided. */}
        {!editing && canWrite && (detail.permit.status === 'draft' || detail.permit.status === 'pending') && (
          <div className="permit-correct">
            <div className="row-actions">
              <Button variant="ghost" size="sm" type="button" disabled={busy} onClick={startEdit}>
                {t('permits.edit.open')}
              </Button>
              {!deleting && (detail.permit.status === 'draft' || detail.permit.lineCount === 0) && (
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDeleting(true)
                    permit.setProblem(null)
                  }}
                >
                  {t('permits.remove.open')}
                </Button>
              )}
            </div>
            {deleting && (
              <div className="permit-reject">
                <strong>{t('permits.remove.title')}</strong>
                <p className="inline-note">{t('permits.remove.body')}</p>
                <div className="row">
                  <Button variant="danger" size="sm" type="button" disabled={busy} onClick={() => void confirmDelete()}>
                    {t('permits.remove.confirm')}
                  </Button>
                  <Button variant="ghost" size="sm" type="button" disabled={busy} onClick={() => setDeleting(false)}>
                    {t('permits.remove.cancel')}
                  </Button>
                </div>
              </div>
            )}
            {problem !== null && !deleting && <p className="form-error">{problem}</p>}
          </div>
        )}

        {/* Undoing the whole document: every line reversed in one transaction,
            with one reason. The admin's alone. */}
        {canReverse && detail.permit.status === 'approved' && !isReversed(detail.permit) && (
          <div className="permit-reject">
            {!reversing ? (
              <Button
                variant="ghost"
                size="sm"
                type="button"
                disabled={busy}
                onClick={() => {
                  setReversing(true)
                  permit.setProblem(null)
                }}
              >
                {t('permits.reverse.open')}
              </Button>
            ) : (
              <>
                <label className="field">
                  <span>{t('permits.reverse.title')}</span>
                  <textarea
                    rows={3}
                    maxLength={500}
                    autoFocus
                    value={reverseReason}
                    onChange={(event) => setReverseReason(event.target.value)}
                  />
                  <span className="inline-note">{t('permits.reverse.hint')}</span>
                </label>
                <div className="row">
                  <Button
                    variant="danger"
                    size="sm"
                    type="button"
                    disabled={busy || reverseReason.trim().length < 3}
                    onClick={() => void confirmReverse()}
                  >
                    {t('permits.reverse.confirm')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setReversing(false)
                      setReverseReason('')
                    }}
                  >
                    {t('permits.reverse.cancel')}
                  </Button>
                </div>
              </>
            )}
            {problem !== null && <p className="form-error">{problem}</p>}
          </div>
        )}

        <div className="permit-note">
          {canWrite ? (
            <label className="field">
              <span>{t('permits.note.label')}</span>
              <textarea
                rows={3}
                maxLength={500}
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
                placeholder={t('permits.note.placeholder')}
              />
              <span className="inline-note">{t('permits.note.notPrinted')}</span>
            </label>
          ) : (
            <>
              <strong>{t('permits.note.label')}</strong>
              <p>{detail.permit.notes ?? t('permits.note.empty')}</p>
            </>
          )}
          {canWrite && (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              disabled={busy || noteDraft.trim() === (detail.permit.notes ?? '')}
              onClick={() => void saveNote()}
            >
              {t('permits.note.save')}
            </Button>
          )}
        </div>

        <PermitLinesTable permit={permit} canWrite={canWrite} />

        <PermitLineForm permit={permit} canWrite={canWrite} batchesError={batchesError} />

        {detail.permit.status !== 'draft' && <p className="inline-note">{t('permits.locked')}</p>}

        {/* A draft needs no save button: every line is written to the server the
            moment it is added. What the screen was missing, at any window width,
            is the two actions that finish the document: send it on, and print it. */}
        <div className="permit-bar no-print">
          <PermitAttachments permitId={detail.permit.id} canUpload={canWrite} />

          <div className="permit-bar-state">
            <Pill tone={statusTone(detail.permit.status)}>{t(`permits.status.${detail.permit.status}`)}</Pill>
            <span className="inline-note">
              {t('permits.col.lineCount', { count: detail.permit.lineCount })} ·{' '}
              <span dir="ltr">{formatQty(detail.permit.qtyTotal)}</span>
            </span>
          </div>
          <div className="row-actions">
            <Button variant="ghost" type="button" disabled={printing} onClick={() => print()}>
              {t('permits.print')}
            </Button>
            {/* The same permit for an inspector or a client who does not read
                Arabic: one more click, not another screen. */}
            <Button variant="ghost" type="button" disabled={printing} onClick={() => print('en')}>
              {t('permits.printEn')}
            </Button>
            <Button variant="ghost" type="button" disabled={printing} onClick={() => share()}>
              {t('permits.share')}
            </Button>
            {canWrite && detail.permit.status === 'draft' && (
              <Button
                variant="primary"
                type="button"
                disabled={busy || detail.lines.length === 0}
                onClick={() => void sendPermit()}
              >
                {t('permits.send')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
