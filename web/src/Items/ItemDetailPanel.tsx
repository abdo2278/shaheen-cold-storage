/**
 * One item, open: its name and category, the minimum the bell watches, its shelf
 * life with the version in force and the history behind it, where it sits now, and
 * what it has done.
 *
 * The shelf-life block never rewrites history: it posts a new version with the date
 * it starts from and the reason for it, and the history under it is the record.
 */
import { useTranslation } from 'react-i18next'
import { Button, DataTable, DateField, NumberInput, Qty, formatDate, formatQty } from '../ui'
import { shelfLifeLabel } from './helpers'
import type { ItemDetail } from './useItemDetail'
import type { ItemList } from './useItemList'

export function ItemDetailPanel({
  detail,
  list,
  canManage,
}: {
  detail: ItemDetail
  list: ItemList
  canManage: boolean
}) {
  const { t } = useTranslation()
  const { categories } = list
  const {
    selected,
    versions,
    holdings,
    ledger,
    ledgerLimit,
    setLedgerLimit,
    busy,
    problem,
    nameAr,
    setNameAr,
    nameEn,
    setNameEn,
    editCategoryId,
    setEditCategoryId,
    minQty,
    setMinQty,
    months,
    setMonths,
    from,
    setFrom,
    reason,
    setReason,
    submitEdit,
    restoreItem,
    setSelected,
    setConfirmOff,
    setOffProblem,
  } = detail
  if (selected === null) return null

  return (
    <>
      <div className="panel-head">
        <span className="panel-title" dir="ltr">
          {selected.code}
        </span>
        <span className="inline-note">{selected.nameAr}</span>
      </div>
      <div className="panel-body">
        {canManage ? (
          <>
            <label className="field">
              <span>{t('items.form.nameAr')}</span>
              <input value={nameAr} onChange={(event) => setNameAr(event.target.value)} />
            </label>
            <label className="field">
              <span>{t('items.form.nameEn')}</span>
              <input dir="ltr" value={nameEn} onChange={(event) => setNameEn(event.target.value)} />
            </label>
            <label className="field">
              <span>{t('items.form.category')}</span>
              <select value={editCategoryId} onChange={(event) => setEditCategoryId(event.target.value)}>
                {(categories.data ?? []).map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.nameAr}
                  </option>
                ))}
              </select>
            </label>
            {/* The figure the bell watches: at or below it in a chamber, he hears
                about the item. Empty means the item is not watched, which is the
                honest default for an imported catalogue that never carried a
                minimum. */}
            <label className="field">
              <span>{t('items.form.minQty')}</span>
              <NumberInput dir="ltr" min={0} value={minQty} onChange={setMinQty} />
            </label>
            <p className="inline-note">{t('items.form.minQtyHint')}</p>

            <h4 className="sub-title">{t('items.shelf.title')}</h4>
            <p className="muted">
              {selected.shelfLifeMonths === null || selected.shelfLifeEffectiveFrom === null
                ? t('items.shelf.none')
                : t('items.shelf.current', {
                    months: t('items.months', { count: selected.shelfLifeMonths }),
                    from: formatDate(selected.shelfLifeEffectiveFrom),
                  })}
            </p>
            <div className="field-row">
              <label className="field">
                <span>{t('items.shelf.months')}</span>
                <NumberInput dir="ltr" min={1} max={60} value={months} onChange={setMonths} />
              </label>
              <label className="field">
                <span>{t('items.shelf.effectiveFrom')}</span>
                <DateField value={from} onChange={setFrom} />
              </label>
            </div>
            <label className="field">
              <span>{t('items.shelf.reason')}</span>
              <input value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
            <p className="inline-note">{t('items.shelf.help')}</p>

            {versions.length > 0 && (
              <>
                <h4 className="sub-title">{t('items.shelf.history')}</h4>
                <ul className="list-plain">
                  {versions.slice(0, 4).map((version) => (
                    <li key={version.id}>
                      <div className="ci-main">
                        <span>{t('items.months', { count: version.months })}</span>
                        <span className="inline-note" dir="ltr">
                          {formatDate(version.effectiveFrom)}
                        </span>
                      </div>
                      <div className="ci-sub">
                        <span>{version.reason}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {problem !== null && <p className="form-error">{problem}</p>}
            <div className="row-actions">
              <Button variant="primary" type="button" disabled={busy} onClick={() => void submitEdit()}>
                {t('items.form.save')}
              </Button>
              <Button variant="ghost" type="button" onClick={() => setSelected(null)}>
                {t('common.cancel')}
              </Button>
              {canManage && selected.isActive && (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    setOffProblem(null)
                    setConfirmOff(true)
                  }}
                >
                  {t('items.off.action')}
                </Button>
              )}
              {canManage && !selected.isActive && (
                <Button variant="ghost" type="button" disabled={busy} onClick={() => void restoreItem()}>
                  {t('items.off.restore')}
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            <dl className="kv">
              <div>
                <dt>{t('items.col.category')}</dt>
                <dd>{selected.categoryNameAr}</dd>
              </div>
              <div>
                <dt>{t('items.col.shelfLife')}</dt>
                <dd>{shelfLifeLabel(t, selected)}</dd>
              </div>
            </dl>
            <p className="muted">{t('items.readOnly')}</p>
          </>
        )}
      </div>

      <div className="panel-body panel-body-flush">
        <h4 className="sub-title">{t('items.where.title')}</h4>
        {holdings.length === 0 ? (
          <p className="muted">{t('items.where.empty')}</p>
        ) : (
          <DataTable
            caption={t('items.where.title')}
            rows={holdings}
            rowKey={(row) => row.warehouseId}
            rowClassName={() => 'row-static'}
            columns={[
              {
                key: 'chamber',
                label: t('items.where.chamber'),
                priority: 'primary',
                render: (row) => (
                  <span className="nowrap" dir="ltr">
                    {row.warehouseCode}
                  </span>
                ),
              },
              {
                key: 'qty',
                label: t('items.where.qty'),
                priority: 'secondary',
                numeric: true,
                render: (row) => <Qty value={row.qty} />,
              },
              {
                key: 'batches',
                label: t('items.where.batches'),
                priority: 'secondary',
                numeric: true,
                render: (row) => row.batches,
              },
              {
                key: 'nearest',
                label: t('items.where.nearest'),
                priority: 'secondary',
                render: (row) => (
                  <span className="nowrap" dir="ltr">
                    {row.nearestExpiry === null ? '—' : formatDate(row.nearestExpiry)}
                  </span>
                ),
              },
            ]}
          />
        )}

        <h4 className="sub-title">{t('items.ledger.title')}</h4>
        {ledger.length === 0 ? (
          <p className="muted">{t('items.ledger.empty')}</p>
        ) : (
          <DataTable
            caption={t('items.ledger.title')}
            rows={ledger}
            rowKey={(row) => row.id}
            rowClassName={() => 'row-static'}
            columns={[
              {
                key: 'date',
                label: t('items.ledger.date'),
                priority: 'primary',
                render: (row) => (
                  <span className="nowrap" dir="ltr">
                    {formatDate(row.movementDate)}
                  </span>
                ),
              },
              {
                key: 'type',
                label: t('items.ledger.type'),
                priority: 'secondary',
                render: (row) => t(`manual.type.${row.type}`, { defaultValue: row.type }),
              },
              {
                key: 'qty',
                label: t('items.ledger.qty'),
                priority: 'secondary',
                numeric: true,
                render: (row) => <span dir="ltr">{formatQty(row.qty)}</span>,
              },
              {
                key: 'permit',
                label: t('items.ledger.permit'),
                priority: 'secondary',
                render: (row) => (
                  <span className="nowrap" dir="ltr">
                    {row.permitNo ?? '—'}
                  </span>
                ),
              },
            ]}
          />
        )}
        {ledger.length > 0 && ledger.length >= ledgerLimit && (
          <Button variant="ghost" type="button" onClick={() => setLedgerLimit((current) => current + 50)}>
            {t('items.ledger.more')}
          </Button>
        )}
      </div>
    </>
  )
}
