/**
 * A new صنف: the code, the two names, the category and the shelf life its first
 * version starts from.
 *
 * The category can be created from here, so a catalogue that has none yet does not
 * send the admin to another screen mid-form.
 */
import { useTranslation } from 'react-i18next'
import { fetchCategories } from '../api'
import { CategoryAdd } from '../CategoryAdd'
import { Button, DateField, ErrorSummary, Field, NumberInput, Select, TextInput } from '../ui'
import type { ItemCreate } from './useItemCreate'
import type { ItemList } from './useItemList'

export function ItemCreatePanel({ create, list }: { create: ItemCreate; list: ItemList }) {
  const { t } = useTranslation()
  const { categories } = list
  const {
    newCode,
    setNewCode,
    newNameAr,
    setNewNameAr,
    newNameEn,
    setNewNameEn,
    newCategoryId,
    setNewCategoryId,
    newMonths,
    setNewMonths,
    newFrom,
    setNewFrom,
    attemptedCreate,
    createShown,
    createErrors,
    submitCreate,
    busy,
    problem,
    setCreating,
  } = create

  return (
    <div className="panel-body">
      <h3 className="panel-title">{t('items.createTitle')}</h3>
      {attemptedCreate && createErrors !== null && (
        <ErrorSummary title={t('items.errSummary')} items={createErrors} />
      )}
      <Field id="item-code" label={t('items.form.code')} hint={t('items.form.codeHelp')} error={createShown('code')} required>
        {(control) => (
          <TextInput
            {...control}
            dir="ltr"
            value={newCode}
            onChange={(event) => setNewCode(event.target.value.toUpperCase())}
            placeholder="CHK-07"
            autoCapitalize="characters"
            autoCorrect="off"
            enterKeyHint="next"
          />
        )}
      </Field>
      <Field id="item-name-ar" label={t('items.form.nameAr')} error={createShown('nameAr')} required>
        {(control) => (
          <TextInput
            {...control}
            value={newNameAr}
            onChange={(event) => setNewNameAr(event.target.value)}
            enterKeyHint="next"
          />
        )}
      </Field>
      <Field id="item-name-en" label={t('items.form.nameEn')}>
        {(control) => (
          <TextInput
            {...control}
            dir="ltr"
            value={newNameEn}
            onChange={(event) => setNewNameEn(event.target.value)}
            enterKeyHint="next"
          />
        )}
      </Field>
      <Field id="item-category" label={t('items.form.category')} error={createShown('category')} required>
        {(control) => (
          <Select
            {...control}
            value={newCategoryId}
            onChange={(event) => setNewCategoryId(event.target.value)}
            options={(categories.data ?? []).map((category) => ({
              value: category.id,
              label: category.nameAr,
            }))}
          />
        )}
      </Field>
      {(categories.data ?? []).length === 0 && <p className="inline-note">{t('categoryAdd.none')}</p>}
      <CategoryAdd
        onCreated={async (name) => {
          const fresh = await fetchCategories()
          categories.reload()
          const made = fresh.find((entry) => entry.nameAr === name)
          if (made) setNewCategoryId(made.id)
        }}
      />
      <div className="field-row">
        <Field id="item-months" label={t('items.shelf.months')} error={createShown('months')} required>
          {(control) => (
            <NumberInput {...control} min={1} max={60} value={newMonths} onChange={setNewMonths} enterKeyHint="next" />
          )}
        </Field>
        <Field id="item-from" label={t('items.shelf.effectiveFrom')} error={createShown('from')} required>
          {(control) => (
            <span id={control.id}>
              <DateField value={newFrom} onChange={setNewFrom} />
            </span>
          )}
        </Field>
      </div>
      {problem !== null && <p className="form-error">{problem}</p>}
      <div className="row-actions">
        <Button variant="primary" type="button" loading={busy} onClick={() => void submitCreate()}>
          {t('items.form.create')}
        </Button>
        <Button variant="ghost" type="button" onClick={() => setCreating(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  )
}
