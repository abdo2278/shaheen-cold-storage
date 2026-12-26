/**
 * Receiving stock into a chamber: an item the warehouse already knows, or — for an
 * admin — a new item and its first cartons in one go.
 *
 * A storekeeper receives items that exist. Creating one is the admin's call, so the
 * new-item fields are not offered to him at all.
 */
import { useTranslation } from 'react-i18next'
import { fetchCategories } from '../api'
import { CategoryAdd } from '../CategoryAdd'
import { Button, DateField, NumberInput, formatDate } from '../ui'
import type { ChambersState } from './types'

export function AddItemForm({ s }: { s: ChambersState }) {
  const { t } = useTranslation()
  const { list, addItem } = s
  const { categories, setMode } = list
  const {
    addCode,
    setAddCode,
    addName,
    setAddName,
    addCategory,
    setAddCategory,
    addExisting,
    setAddExisting,
    itemSearch,
    setItemSearch,
    addMonths,
    setAddMonths,
    addProduction,
    setAddProduction,
    addCartons,
    setAddCartons,
    addProblem,
    busy,
    itemChoices,
    canManage,
    submitAddItem,
  } = addItem

  /* The shelf life the batch's expiry is computed from: the item's own when he
     picked one, the field's value when he is creating the item here. Null when
     the picked item has no shelf life in the register, and then the line says so
     instead of promising a date it cannot know. */
  const chosen = itemChoices.find((option) => option.id === addExisting)
  const shelfMonths =
    addExisting === ''
      ? (Number.isFinite(Number(addMonths)) && Number(addMonths) > 0 ? Number(addMonths) : null)
      : (chosen?.shelfLifeMonths ?? null)

  return (
    <>
      {/* An item the warehouse already holds needs only a new batch: he picks it
          here, and the code, name and category fields go away. */}
      <label className="field">
        <span>{t('chambers.addItem.searchItems')}</span>
        <input
          value={itemSearch}
          onChange={(event) => setItemSearch(event.target.value)}
          placeholder={t('chambers.addItem.searchItems')}
        />
      </label>
      <label className="field">
        <span>{t('chambers.addItem.pickItem')}</span>
        <select value={addExisting} onChange={(event) => setAddExisting(event.target.value)}>
          {canManage && <option value="">{t('chambers.addItem.newItem')}</option>}
          {!canManage && (
            <option value="" disabled>
              {t('chambers.receive.pick')}
            </option>
          )}
          {itemChoices.map((option) => (
            <option key={option.id} value={option.id}>
              {option.nameAr} — {option.code}
            </option>
          ))}
        </select>
      </label>

      {addExisting === '' && canManage ? (
        <>
          <p className="muted">{t('chambers.addItem.note')}</p>
          <label className="field">
            <span>{t('items.form.code')}</span>
            <input dir="ltr" value={addCode} onChange={(event) => setAddCode(event.target.value)} />
          </label>
          <label className="field">
            <span>{t('items.form.nameAr')}</span>
            <input value={addName} onChange={(event) => setAddName(event.target.value)} />
          </label>
          <label className="field">
            <span>{t('items.form.category')}</span>
            <select value={addCategory} onChange={(event) => setAddCategory(event.target.value)}>
              <option value="">—</option>
              {(categories.data ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.nameAr}
                </option>
              ))}
            </select>
          </label>
          {(categories.data ?? []).length === 0 && <p className="inline-note">{t('categoryAdd.none')}</p>}
          <CategoryAdd
            onCreated={async (name) => {
              const fresh = await fetchCategories()
              categories.reload()
              const made = fresh.find((entry) => entry.nameAr === name)
              if (made) setAddCategory(made.id)
            }}
          />
        </>
      ) : addExisting === '' ? (
        <p className="inline-note">{t('chambers.receive.none')}</p>
      ) : (
        <p className="inline-note">{t('chambers.addItem.existingNote')}</p>
      )}

      <div className="field-row">
        <label className="field">
          <span>
            {t('chambers.addItem.production')}
            <span className="field-required" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <DateField value={addProduction} onChange={setAddProduction} />
        </label>
        {addExisting === '' && (
          <label className="field">
            <span>{t('items.shelf.months')}</span>
            <NumberInput dir="ltr" min={1} max={60} value={addMonths} onChange={setAddMonths} />
          </label>
        )}
      </div>
      <label className="field">
        <span>
          {t('chambers.addItem.cartons')}
          <span className="field-required" aria-hidden="true">
            {' *'}
          </span>
        </span>
        <input
          dir="ltr"
          inputMode="decimal"
          value={addCartons}
          onChange={(event) => setAddCartons(event.target.value)}
        />
      </label>
      {/* What the button writes, in one line, because this one adds stock — and
          the reason it is not shown next to a failure: on 2026-12-26 the error
          and this line sat one under the other, so «حصل خطأ في السيرفر» ran
          straight into «هيتضاف 5000 كرتونة» and read as one mangled sentence
          saying the batch had been added. A problem replaces the promise. */}
      {addProblem !== null ? (
        <p className="form-error" role="alert">
          {addProblem}
        </p>
      ) : (
        <p className="inline-note">
          {shelfMonths === null
            ? t('chambers.addItem.consequenceNoShelf', {
                cartons: addCartons === '' ? '0' : addCartons,
                production: formatDate(addProduction),
              })
            : t('chambers.addItem.consequence', {
                cartons: addCartons === '' ? '0' : addCartons,
                production: formatDate(addProduction),
                months: shelfMonths,
              })}
        </p>
      )}
      <div className="row-actions">
        <Button
          variant="primary"
          type="button"
          disabled={busy || (!canManage && addExisting === '')}
          onClick={() => void submitAddItem()}
        >
          {addExisting === '' ? t('chambers.addItem.submit') : t('chambers.addItem.submitBatch')}
        </Button>
        <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
          {t('common.cancel')}
        </Button>
      </div>
    </>
  )
}
