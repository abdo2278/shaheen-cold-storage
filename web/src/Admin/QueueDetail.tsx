/**
 * One queued request, opened: the permit's lines with each line's own balance, or
 * one submission's batch facts, and the two decisions on it.
 *
 * A permit spans chambers, so one "available" figure stood for lines that had
 * nothing to do with each other; its lines carry their own balances here instead.
 */
import { useTranslation } from 'react-i18next'
import type { PermitLine, QueueRow } from '../api'
import { Button, ItemCell, Pill, formatDate, formatDateTime, formatQty } from '../ui'

export interface QueueDetailProps {
  open: QueueRow
  permitLines: PermitLine[]
  balanceByLine: Map<string, number>
  shortLines: number
  note: string
  setNote: (value: string) => void
  reason: string
  setReason: (value: string) => void
  problem: string | null
  busy: boolean
  arabic: boolean
  onDecidePermit: (action: 'approve' | 'reject') => void
  onDecideRow: (row: QueueRow, action: 'approve' | 'reject') => void
  onConfirmReject: () => void
}

export function QueueDetail({
  open,
  permitLines,
  balanceByLine,
  shortLines,
  note,
  setNote,
  reason,
  setReason,
  problem,
  busy,
  arabic,
  onDecidePermit,
  onDecideRow,
  onConfirmReject,
}: QueueDetailProps) {
  const { t } = useTranslation()

  return (
    <>
      <div className="panel-head">
        <span className="panel-title">
          {t('queue.detail')} <span dir="ltr">{open.permitNo}</span>
        </span>
      </div>
      <div className="panel-body sheet-body" key={open.id}>
        {open.kind === 'permit' ? (
          <>
            <dl className="kv">
              <dt>{t('queue.col.permit')}</dt>
              <dd dir="ltr">{open.permitNo}</dd>
              <dt>{t('admin.queue.lines')}</dt>
              <dd>{open.lineCount}</dd>
              <dt>{t('admin.queue.asked')}</dt>
              <dd>{open.qtyRequested}</dd>
              <dt>{t('admin.queue.receiver')}</dt>
              <dd>{open.receiverName ?? '—'}</dd>
              <dt>{t('admin.queue.storekeeper')}</dt>
              <dd dir="ltr">{open.storekeeperUsername}</dd>
              <dt>{t('admin.audit.when')}</dt>
              <dd dir="ltr">{formatDateTime(open.receivedAt)}</dd>
            </dl>
            {open.conflictDetail?.code && (
              <div className="notice">
                {t(`conflict.reasons.${open.conflictDetail.code}`, { defaultValue: open.conflictDetail.code })}
              </div>
            )}
            {shortLines > 0 && (
              <div className="notice">{t('approvals.shortLinesNotice', { count: shortLines })}</div>
            )}
            <ul className="lines-list">
              {permitLines.map((line) => {
                const balance = balanceByLine.get(line.id)
                const short = balance !== undefined && Number(line.qty) > balance
                return (
                  <li key={line.id}>
                    <span>
                      {t('dispatch.line', {
                        chamber: line.chamberCode,
                        qty: formatQty(line.qty),
                      })}
                    </span>
                    {balance !== undefined && (
                      <span className={short ? 'inline-note qty-short' : 'inline-note'}>
                        {t('approvals.lineBalance', { balance: formatQty(balance) })}
                      </span>
                    )}
                    {short && <Pill tone="warn">{t('approvals.shortLine')}</Pill>}
                    <span className="muted" dir="ltr">
                      {line.itemCode}
                    </span>
                  </li>
                )
              })}
            </ul>
            {problem && <div className="notice">{problem}</div>}
            <label className="field">
              <span>{t('admin.queue.permitNote')}</span>
              <input value={note} onChange={(event) => setNote(event.target.value)} />
            </label>
            <label className="field">
              <span>{t('admin.queue.permitReason')}</span>
              <input value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
            <div className="row-actions queue-actions">
              <button
                type="button"
                className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'}
                disabled={busy}
                onClick={() => onDecidePermit('approve')}
              >
                {t('queue.approve')}
              </button>
              <Button
                variant="danger"
                type="button"
                disabled={busy || reason.trim().length < 3}
                onClick={() => onDecidePermit('reject')}
              >
                {t('queue.reject')}
              </Button>
            </div>
          </>
        ) : (
          <>
            <dl className="kv">
              <dt>{t('admin.queue.item')}</dt>
              <dd>
                <ItemCell code={open.itemCode} name={arabic ? open.itemNameAr : null} />
              </dd>
              <dt>{t('admin.queue.chamber')}</dt>
              <dd dir="ltr">{open.warehouseCode}</dd>
              <dt>{t('admin.queue.produced')}</dt>
              <dd dir="ltr">{formatDate(open.productionDate)}</dd>
              <dt>{t('admin.queue.expires')}</dt>
              <dd dir="ltr">{formatDate(open.expiryDate)}</dd>
              <dt>{t('admin.queue.asked')}</dt>
              <dd>{open.qtyRequested}</dd>
              <dt>{t('admin.queue.available')}</dt>
              <dd>{open.availableQty}</dd>
              <dt>{t('admin.queue.receiver')}</dt>
              <dd>{open.receiverName ?? '—'}</dd>
              <dt>{t('admin.queue.storekeeper')}</dt>
              <dd dir="ltr">{open.storekeeperUsername}</dd>
              <dt>{t('admin.audit.when')}</dt>
              <dd dir="ltr">{formatDateTime(open.receivedAt)}</dd>
            </dl>
            {open.conflictDetail?.code && (
              <div className="notice">
                {t(`conflict.reasons.${open.conflictDetail.code}`, { defaultValue: open.conflictDetail.code })}
              </div>
            )}
            <div className="row-actions queue-actions">
              <button
                type="button"
                className={busy ? 'btn btn-primary is-busy' : 'btn btn-primary'}
                disabled={busy}
                onClick={() => onDecideRow(open, 'approve')}
              >
                {t('queue.approve')}
              </button>
              <Button variant="danger" type="button" disabled={busy} onClick={onConfirmReject}>
                {t('queue.reject')}
              </Button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
