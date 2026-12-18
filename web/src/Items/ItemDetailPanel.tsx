/**
 * One item, open: the item as a thing in the store rather than a row of a form.
 *
 * The top is what the item is and how much of it there is; then the three things
 * a person does with it (صرف، استلام، تعديل), where it sits now as rows, and its
 * own ledger as rows. The edit form, including the shelf-life block that never
 * rewrites a batch that already exists, is behind تعديل: an open item is a place
 * to read first and change second.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button, DateField, NumberInput, Pill, formatDate, formatQty } from '../ui'
import { movementTypeLabel } from '../Chambers/helpers'
import { shelfLifeLabel } from './helpers'
import type { ItemDetail } from './useItemDetail'
import type { ItemList } from './useItemList'

export function ItemDetailPanel({
  detail,
  list,
  canManage,
  onGo,
  onDispatchItem,
}: {
  detail: ItemDetail
  list: ItemList
  canManage: boolean
  onGo?: (tab: 'chambers' | 'dispatch') => void
  /** Hand the item to the dispatch screen, already chosen. */
  onDispatchItem?: (itemId: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { categories } = list
  const [editing, setEditing] = useState(false)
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
    close,
    setConfirmOff,
    setOffProblem,
  } = detail
  if (selected === null) return null

  /* Where the item is, added up from the batches it sits in: the same figures the
     card shows, from the same read. */
  const cartons = holdings.reduce((sum, holding) => sum + holding.qty, 0)
  const batches = holdings.reduce((sum, holding) => sum + holding.batches, 0)
  const nearest = holdings.reduce<string | null>(
    (soonest, holding) =>
      holding.nearestExpiry === null || holding.nearestExpiry === ''
        ? soonest
        : soonest === null || holding.nearestExpiry < soonest
          ? holding.nearestExpiry
          : soonest,
    null,
  )

  return (
    <>
      <div className="panel-head item-detail-head">
        <div className="item-detail-titles">
          <span className="item-detail-name">{selected.nameAr}</span>
          <span className="item-detail-meta">
            <span className="num" dir="ltr">
              {selected.code}
            </span>
            <span className="item-detail-dot" aria-hidden="true">
              ·
            </span>
            <span>{selected.categoryNameAr}</span>
            {!selected.isActive && <Pill tone="bad">{t('items.state.stopped')}</Pill>}
          </span>
        </div>
        <button
          type="button"
          className="iconbtn"
          aria-label={t('common.close')}
          onClick={() => {
            setEditing(false)
            close()
          }}
        >
          <X size={18} />
        </button>
      </div>

      <div className="panel-body">
        <div className="item-figures">
          <div className="item-figure">
            <span className="item-figure-value num">{formatQty(cartons)}</span>
            <span className="item-figure-label">{t('items.card.cartons')}</span>
          </div>
          <div className="item-figure">
            <span className="item-figure-value num">{holdings.length}</span>
            <span className="item-figure-label">{t('items.detail.chambers')}</span>
          </div>
          <div className="item-figure">
            <span className="item-figure-value num">{batches}</span>
            <span className="item-figure-label">{t('items.detail.batches')}</span>
          </div>
          <div className="item-figure">
            <span className="item-figure-value item-figure-date num" dir="ltr">
              {nearest === null ? '—' : formatDate(nearest)}
            </span>
            <span className="item-figure-label">{t('items.where.nearest')}</span>
          </div>
        </div>

        {canManage && !editing && (
          <div className="chamber-actions">
            {onDispatchItem !== undefined && (
              <button type="button" className="tap tap-primary" onClick={() => onDispatchItem(selected.id)}>
                {t('items.detail.dispatch')}
              </button>
            )}
            {onGo !== undefined && (
              <button type="button" className="tap tap-secondary" onClick={() => onGo('chambers')}>
                {t('items.detail.receive')}
              </button>
            )}
            <button type="button" className="tap tap-secondary" onClick={() => setEditing(true)}>
              {t('items.detail.edit')}
            </button>
          </div>
        )}

        <h4 className="sub-title">{t('items.where.title')}</h4>
        {holdings.length === 0 ? (
          <p className="muted">{t('items.where.empty')}</p>
        ) : (
          <ul className="place-list">
            {holdings.map((holding) => (
              <li key={holding.warehouseId} className="place-row">
                <span className="place-name" dir="ltr">
                  {holding.warehouseCode}
                </span>
                <span className="place-figures">
                  <span className="place-qty num">
                    {formatQty(holding.qty)} <span className="place-unit">{t('items.card.cartons')}</span>
                  </span>
                  <span className="place-batches">{t('chambers.inside.batches', { count: holding.batches })}</span>
                </span>
                <span className="place-expiry" dir="ltr">
                  {holding.nearestExpiry === null ? t('items.card.noExpiry') : formatDate(holding.nearestExpiry)}
                </span>
              </li>
            ))}
          </ul>
        )}

        <h4 className="sub-title">{t('items.ledger.title')}</h4>
        {ledger.length === 0 ? (
          <p className="muted">{t('items.ledger.empty')}</p>
        ) : (
          <>
            <ul className="move-list">
              {ledger.map((row) => (
                <li key={row.id} className="move-row">
                  <span className="move-when num" dir="ltr">
                    {formatDate(row.movementDate)}
                  </span>
                  <span className="move-what">
                    <span className="move-item">{movementTypeLabel(t, i18n, row.type)}</span>
                    {row.reason !== null && row.reason !== '' && <span className="move-kind">{row.reason}</span>}
                  </span>
                  <span className="move-qty num" dir="ltr">
                    {formatQty(row.qty)}
                  </span>
                  <span className="move-permit">
                    {row.permitNo === null ? t('chambers.noPermit') : t('chambers.permit', { no: row.permitNo })}
                  </span>
                </li>
              ))}
            </ul>
            {ledger.length >= ledgerLimit && (
              <Button variant="ghost" size="sm" type="button" onClick={() => setLedgerLimit((current) => current + 20)}>
                {t('items.ledger.more')}
              </Button>
            )}
          </>
        )}
      </div>

      {editing && canManage && (
        <div className="panel-body panel-body-flush">
          <h4 className="sub-title">{t('items.detail.edit')}</h4>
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
            <Button variant="ghost" type="button" onClick={() => setEditing(false)}>
              {t('common.cancel')}
            </Button>
            {selected.isActive ? (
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
            ) : (
              <Button variant="ghost" type="button" disabled={busy} onClick={() => void restoreItem()}>
                {t('items.off.restore')}
              </Button>
            )}
          </div>
        </div>
      )}

      {!canManage && (
        <div className="panel-body panel-body-flush">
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
        </div>
      )}
    </>
  )
}
