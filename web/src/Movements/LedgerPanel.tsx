/**
 * The ledger: the recent movements, filtered by item, expiry and type, with the
 * two papers that hang off a row.
 *
 * One item with one expiry date is one batch, so those two filters answer "where
 * did this batch go" without opening the batch screen.
 */
import { useTranslation } from 'react-i18next'
import { Button, DataTable, DateField, EmptyState, ErrorState, Pager, Pill, Skeleton, formatDate } from '../ui'
import { DeskTable } from '../DeskTable'
import { LEDGER_PAGE, TYPE_TOKENS, TYPE_TONE, num } from './helpers'
import type { MovementsState } from './useMovements'

export function LedgerPanel({ s }: { s: MovementsState }) {
  const { t } = useTranslation()
  const {
    ledger,
    rows,
    ledgerTotal,
    ledgerPages,
    ledgerPage,
    setLedgerPage,
    ledgerItem,
    setLedgerItem,
    ledgerExpiry,
    setLedgerExpiry,
    ledgerTypes,
    setLedgerTypes,
    printLang,
    setPrintLang,
    items,
    batchById,
    printing,
    canPrint,
    canReverse,
    printMovement,
    typeLabel,
    permitLabel,
    setAction,
    setReverseTarget,
    setReverseReason,
    reset,
  } = s

  /** True when any of the three filters is set: an empty list then means "no
   *  match", not "nothing has happened yet". */
  const filtered = ledgerItem !== '' || ledgerExpiry !== '' || ledgerTypes.length > 0

  return (
        <section className="panel">
          <div className="panel-head">
            <h3>{t('manual.ledger')}</h3>
            {/* One item with one expiry date is one batch, so these two answer
                "where did this batch go" without opening the batch screen. */}
            <div className="ledger-filters">
              <label className="field">
                <span>{t('manual.filterItem')}</span>
                <select value={ledgerItem} onChange={(event) => setLedgerItem(event.target.value)}>
                  <option value="">{t('manual.allItems')}</option>
                  {(items.data ?? []).map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.nameAr}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('manual.filterExpiry')}</span>
                <DateField value={ledgerExpiry} onChange={setLedgerExpiry} label={t('manual.filterExpiry')} />
              </label>
              <div className="field">
                <span>{t('manual.printLang')}</span>
                <div className="chips-inline" role="group" aria-label={t('manual.printLang')}>
                  {(['ar', 'en'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      aria-pressed={printLang === lang}
                      className="chip-btn"
                      onClick={() => setPrintLang(lang)}
                    >
                      {t(`manual.printLang.${lang}`)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field ledger-types">
                <span>{t('manual.filterType')}</span>
                <div className="chips-inline" role="group" aria-label={t('manual.filterType')}>
                  {TYPE_TOKENS.map((token) => {
                    const on = ledgerTypes.includes(token)
                    return (
                      <button
                        key={token}
                        type="button"
                        aria-pressed={on}
                        className="chip-btn"
                        onClick={() =>
                          setLedgerTypes(on ? ledgerTypes.filter((held) => held !== token) : [...ledgerTypes, token])
                        }
                      >
                        {t(`manual.type.${token}`)}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
          {ledger.loading ? (
            <div className="panel-body">
              <Skeleton rows={5} />
            </div>
          ) : ledger.error ? (
            <div className="panel-body">
              <ErrorState title={t('manual.error')} body={ledger.error} onRetry={ledger.reload} />
            </div>
          ) : rows.length === 0 ? (
            <div className="panel-body">
              {/* An empty list under a filter says so; only an unfiltered list is
                  a ledger that has nothing in it yet. */}
              <EmptyState
                title={t(filtered ? 'manual.ledgerEmptyFiltered' : 'manual.ledgerEmpty')}
                body={filtered ? t('manual.ledgerEmptyFilteredBody') : undefined}
              />
            </div>
          ) : (
            <>
            <DeskTable screen="movements"
              caption={t('manual.ledger')}
              rows={rows}
              rowKey={(row) => row.id}
              rowClassName={() => 'row-static'}
              columns={[
                {
                  key: 'item',
                  label: t('manual.col.item'),
                  priority: 'primary',
                  render: (row) => {
                    const batch = batchById.get(row.batchId)
                    return (
                      <>
                        <div>{row.itemNameAr ?? batch?.itemName ?? '—'}</div>
                        {row.warehouseCode !== undefined || batch?.chamberName ? (
                          <div className="inline-note">
                            {t('manual.chamberShort', { code: row.warehouseCode ?? batch?.chamberName ?? '' })}
                          </div>
                        ) : null}
                      </>
                    )
                  },
                },
                {
                  key: 'date',
                  label: t('manual.col.date'),
                  priority: 'secondary',
                  render: (row) => <span dir="ltr">{formatDate(row.movementDate)}</span>,
                },
                {
                  key: 'type',
                  label: t('manual.col.type'),
                  priority: 'secondary',
                  cellClassName: 'cell-status',
                  render: (row) => <Pill tone={TYPE_TONE[row.type] ?? 'neutral'}>{typeLabel(row)}</Pill>,
                },
                {
                  key: 'cartons',
                  label: t('manual.col.cartons'),
                  priority: 'secondary',
                  numeric: true,
                  render: (row) => num(row.type === 'adjustment' ? row.qtyDelta : row.qty),
                },
                {
                  key: 'permit',
                  label: t('manual.col.permit'),
                  priority: 'extra',
                  render: (row) => <span className="nowrap">{permitLabel(row)}</span>,
                },
                {
                  key: 'reason',
                  label: t('manual.col.reason'),
                  priority: 'extra',
                  render: (row) => <span className="muted">{row.reason ?? '—'}</span>,
                },
              ]}
              rowActions={
                canReverse || canPrint
                  ? (row) => (
                      <div className="ledger-actions">
                        {canPrint && row.permitNo !== null && (
                          <Button variant="ghost" size="sm" type="button"
                            disabled={printing === row.id}
                            onClick={() => void printMovement(row, 'permit')}>
                            {t('manual.printPermit')}
                          </Button>
                        )}
                        {canPrint && (row.type === 'inflow' || row.type === 'return') && (
                          <Button variant="ghost" size="sm" type="button"
                            disabled={printing === row.id}
                            onClick={() => void printMovement(row, 'receipt')}>
                            {t('manual.printReceipt')}
                          </Button>
                        )}
                        {canReverse &&
                          (row.type === 'reversal' ? (
                            <span className="inline-note">{t('manual.notReversible')}</span>
                          ) : (
                            <Button variant="ghost" size="sm" type="button"
                              onClick={() => {
                                setAction('reverse')
                                setReverseTarget(row)
                                setReverseReason('')
                                reset()
                              }}>
                              {t('manual.reverseAction')}
                            </Button>
                          ))}
                      </div>
                    )
                  : undefined
              }
            />
            <div className="panel-body">
              <Pager
                state={t('manual.pagerState', { page: ledgerPage, pages: ledgerPages, total: ledgerTotal })}
                page={ledgerPage}
                pageCount={ledgerPages}
                onPrev={() => setLedgerPage((value) => Math.max(1, value - 1))}
                onNext={() => setLedgerPage((value) => Math.min(ledgerPages, value + 1))}
              />
            </div>
            </>
          )}
        </section>
  )
}
