/**
 * الحركات اليدوية: the four things an admin records by hand.
 *
 * The ledger already exists and is tested on the server; this screen is the way
 * to it without a workbook. One action at a time, the form on the side and the
 * recent movements beside it, because every one of these actions answers the
 * question "did it land?" and the answer is the row at the top of the list.
 *
 * A reversal does not delete anything: it records the opposite movement and
 * points at the one it answers, so the history stays true.
 *
 * The screen is the ledger panel and the action forms; the state behind both is
 * `useMovements`.
 */
import { useTranslation } from 'react-i18next'
import { ForbiddenNotice, PageHeader, formatDate } from '../ui'
import { ActionForms } from './ActionForms'
import { LedgerPanel } from './LedgerPanel'
import type { MovementsProps } from './helpers'
import { useMovements } from './useMovements'

export function Movements(props: MovementsProps) {
  const { t } = useTranslation()
  const s = useMovements(props)

  if (s.ledger.forbidden) return <ForbiddenNotice />
  if (s.actions.length === 0) return <ForbiddenNotice />

  return (
    <div className="page">
      {/* Printed above the ledger and nowhere else: the sheet has to say which
          rows it holds, or a filtered print reads as the whole ledger. */}
      <div className="print-head">
        <div className="print-brand">{t('app.short')}</div>
        <div className="print-title">{t('manual.ledger')}</div>
        <div className="print-date" dir="auto">
          {t('manual.printFilters', {
            item: s.ledgerItemName ?? t('manual.allItems'),
            expiry: s.ledgerExpiry === '' ? '—' : formatDate(s.ledgerExpiry),
            types:
              s.ledgerTypes.length === 0
                ? t('manual.allTypes')
                : s.ledgerTypes.map((token) => t(`manual.type.${token}`)).join(' · '),
          })}
        </div>
      </div>
      <PageHeader title={t('manual.title')} sub={t('manual.sub')}>
        <button type="button" className="btn btn-ghost no-print" onClick={() => void s.printLedger()}>
          {t('manual.printLedger')}
        </button>
        <button type="button" className="btn btn-ghost no-print" onClick={() => void s.exportLedger()}>
          {t('manual.exportLedger')}
        </button>
      </PageHeader>

      <div className="seg no-print" role="tablist" aria-label={t('manual.title')}>
        {s.actions.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={s.action === name}
            className={s.action === name ? 'seg-btn seg-btn-active' : 'seg-btn'}
            onClick={() => {
              s.setAction(name)
              s.reset()
            }}
          >
            {t(`manual.action.${name}`)}
          </button>
        ))}
      </div>

      {s.printProblem && (
        <div className="notice notice-error" role="alert">
          {s.printProblem}
        </div>
      )}
      {s.exportProblem && (
        <div className="notice notice-error" role="alert">
          {t('manual.exportProblem', { message: s.exportProblem })}
        </div>
      )}

      <div className="split split-chambers">
        <LedgerPanel s={s} />

        <aside className="panel split-aside mv-form no-print">
          <div className="panel-head">
            <h3>{t(`manual.action.${s.action}`)}</h3>
          </div>
          <div className="panel-body">
            <ActionForms s={s} />
          </div>
        </aside>
      </div>
    </div>
  )
}
