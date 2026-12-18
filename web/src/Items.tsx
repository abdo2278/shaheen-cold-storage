/**
 * الأصناف: the item list an admin curates.
 *
 * Three things happen on this screen: a search over the list, one item's name
 * and category, and its shelf life. The shelf life is the careful one. A change
 * never rewrites a batch that already exists: the panel posts a new version
 * with the date it starts from and the reason for it, and the list keeps
 * showing the version in force today.
 *
 * Create is here because the owner asked to add a صنف himself: without it the
 * item list only ever holds what the workbook import brought in.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUnsavedGuard } from './history-guards'
import {
  addShelfLife,
  createItem,
  fetchBatchRecords,
  fetchCategories,
  fetchItemDetail,
  fetchItemMovements,
  fetchItemPage,
  updateItem,
  type ItemMovementRow,
  type ItemRecord,
  type ShelfLifeVersion,
} from './api'
import { CategoryAdd } from './CategoryAdd'
import {
  DataTable,
  DateField,
  EmptyState,
  ErrorState,
  ErrorSummary,
  Field,
  NumberInput,
  PageHeader,
  Pager,
  Pill,
  Qty,
  Select,
  Skeleton,
  TextInput,
  formatDate,
  formatQty,
  useAsync,
  useToast,
} from './ui'
import { Button } from './ui'
import { errorTextFor } from './error-messages'
import { dateIssue, focusFirstInvalidSoon } from './validation'
import { clearDraft, useDraft } from './use-draft'
import { useQuery } from './query'
import { LOOKUP } from './query-keys'

const CODE = /^[A-Z0-9][A-Z0-9-]*$/
/** How many items one page of the list holds. */
const ITEMS_PAGE = 30

/** Today as the date input wants it, in the browser's own calendar. */
function todayIso(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function Items({
  canManage = false,
  focusItemId = null,
  onFocusConsumed,
  onOpenItem,
}: {
  canManage?: boolean
  focusItemId?: string | null
  onFocusConsumed?: () => void
  onOpenItem?: (itemId: string) => void
}) {
  const { t } = useTranslation()
  const { show } = useToast()

  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [itemRows, setItemRows] = useState<ItemRecord[]>([])
  const [itemTotal, setItemTotal] = useState(0)
  const [listLoading, setListLoading] = useState(true)
  const [listProblem, setListProblem] = useState<string | null>(null)
  const [applied, setApplied] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [holdings, setHoldings] = useState<
    Array<{ warehouseId: string; warehouseCode: string; qty: number; batches: number; nearestExpiry: string | null }>
  >([])
  const [ledger, setLedger] = useState<ItemMovementRow[]>([])
  // The ledger opens on the newest twenty rows; "show more" asks for fifty more
  // rather than leaving the older ones unreachable.
  const [ledgerLimit, setLedgerLimit] = useState(20)
  const [confirmOff, setConfirmOff] = useState(false)
  const [offProblem, setOffProblem] = useState<string | null>(null)

  const [selected, setSelected] = useState<ItemRecord | null>(null)
  const [versions, setVersions] = useState<ShelfLifeVersion[]>([])
  const [creating, setCreating] = useState(false)
  // The item form, new or edited, is unsaved work until it is saved.
  useUnsavedGuard(creating || selected !== null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const [newCode, setNewCode] = useState('')
  const [newNameAr, setNewNameAr] = useState('')
  const [newNameEn, setNewNameEn] = useState('')
  const [newCategoryId, setNewCategoryId] = useState('')
  const [newMonths, setNewMonths] = useState('12')
  const [newFrom, setNewFrom] = useState(todayIso)
  /** The messages wait for the first attempt. */
  const [attemptedCreate, setAttemptedCreate] = useState(false)

  const [nameAr, setNameAr] = useState('')
  const [nameEn, setNameEn] = useState('')
  const [editCategoryId, setEditCategoryId] = useState('')
  const [minQty, setMinQty] = useState('')
  const [months, setMonths] = useState('')
  const [from, setFrom] = useState(todayIso)
  const [reason, setReason] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setApplied(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const filters = useCallback(
    () => ({
      search: applied === '' ? undefined : applied,
      categoryId: categoryFilter === '' ? undefined : categoryFilter,
      active: showInactive ? undefined : true,
      limit: ITEMS_PAGE,
      page,
    }),
    [applied, categoryFilter, showInactive, page],
  )

  const loadItems = useCallback(async () => {
    setListLoading(true)
    setListProblem(null)
    try {
      const answer = await fetchItemPage(filters())
      setItemRows(answer.rows)
      setItemTotal(answer.total)
    } catch (failure) {
      setListProblem(errorTextFor(failure))
      setItemRows([])
      setItemTotal(0)
    } finally {
      setListLoading(false)
    }
  }, [filters])

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  // A new filter is a new list, so it starts at its first page.
  useEffect(() => {
    setPage(1)
  }, [applied, categoryFilter, showInactive])

  const categories = useQuery(LOOKUP.categories, useCallback(() => fetchCategories(), []))
  const rows = itemRows
  const pageCount = Math.max(1, Math.ceil(itemTotal / ITEMS_PAGE))

  const selectedId = selected?.id ?? null

  // Where the item is right now, and what it has done: two reads that already
  // exist on the server, asked per item rather than per screen.
  useEffect(() => {
    if (selectedId === null) {
      setHoldings([])
      setLedger([])
      return
    }
    let live = true
    fetchBatchRecords({ itemId: selectedId })
      .then((records) => {
        if (!live) return
        const byChamber = new Map<
          string,
          { warehouseId: string; warehouseCode: string; qty: number; batches: number; nearestExpiry: string | null }
        >()
        for (const record of records) {
          const current =
            byChamber.get(record.warehouseId) ?? {
              warehouseId: record.warehouseId,
              warehouseCode: record.warehouseCode,
              qty: 0,
              batches: 0,
              nearestExpiry: null,
            }
          current.qty += record.qtyOnHand
          current.batches += 1
          if (
            record.expiryDate !== '' &&
            (current.nearestExpiry === null || record.expiryDate < current.nearestExpiry)
          ) {
            current.nearestExpiry = record.expiryDate
          }
          byChamber.set(record.warehouseId, current)
        }
        setHoldings([...byChamber.values()].sort((a, b) => b.qty - a.qty))
      })
      .catch(() => {
        if (live) setHoldings([])
      })
    fetchItemMovements(selectedId, ledgerLimit)
      .then((movements) => {
        if (live) setLedger(movements)
      })
      .catch(() => {
        if (live) setLedger([])
      })
    return () => {
      live = false
    }
  }, [selectedId, ledgerLimit])

  async function stopItem() {
    if (selected === null) return
    setBusy(true)
    setOffProblem(null)
    try {
      await updateItem(selected.id, { isActive: false })
      setConfirmOff(false)
      setSelected({ ...selected, isActive: false })
      show(t('items.off.stopped'))
      void loadItems()
    } catch (error) {
      setOffProblem(errorTextFor(error))
    } finally {
      setBusy(false)
    }
  }

  async function restoreItem() {
    if (selected === null) return
    setBusy(true)
    setOffProblem(null)
    try {
      await updateItem(selected.id, { isActive: true })
      setSelected({ ...selected, isActive: true })
      show(t('items.off.restored'))
      void loadItems()
    } catch (error) {
      setProblem(errorTextFor(error))
    } finally {
      setBusy(false)
    }
  }

  const openEdit = useCallback(async (item: ItemRecord) => {
    setCreating(false)
    setSelected(item)
    setNameAr(item.nameAr)
    setNameEn(item.nameEn ?? '')
    setEditCategoryId(item.categoryId)
    setMinQty(item.minQty === null || item.minQty === undefined ? '' : String(item.minQty))
    setMonths(item.shelfLifeMonths === null ? '' : String(item.shelfLifeMonths))
    setFrom(todayIso())
    setReason('')
    setProblem(null)
    setVersions([])
    try {
      const detail = await fetchItemDetail(item.id)
      setVersions(detail.shelfLife)
    } catch {
      // The versions are history, not the form: a failed read leaves the form usable.
    }
  }, [])

  // The chamber detail hands over the item it wants opened.
  useEffect(() => {
    if (focusItemId === null || focusItemId === undefined || focusItemId === '') return
    let live = true
    fetchItemDetail(focusItemId)
      .then((detail) => {
        if (!live) return
        void openEdit(detail.item)
        onFocusConsumed?.()
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [focusItemId, openEdit, onFocusConsumed])

  /**
   * A half-typed item survives a refresh. The catalogue is filled in between
   * other jobs, so the form is often left and come back to.
   */
  useDraft(
    'items.new',
    {
      code: newCode,
      nameAr: newNameAr,
      nameEn: newNameEn,
      categoryId: newCategoryId,
      months: newMonths,
      from: newFrom,
    },
    (draft) => {
      setCreating(true)
      setNewCode(draft.code)
      setNewNameAr(draft.nameAr)
      setNewNameEn(draft.nameEn)
      setNewCategoryId(draft.categoryId)
      setNewMonths(draft.months)
      setNewFrom(draft.from)
    },
  )

  /**
   * The create form's own refusals, so each message sits under its field and the
   * summary at the top links to it. They are computed on every render and only
   * shown after the first attempt: a form that turns red while it is still being
   * filled in is a form that argues with the person using it.
   */
  const createFields = [
    {
      field: 'item-code',
      label: t('items.form.code'),
      message: CODE.test(newCode.trim().toUpperCase()) ? null : t('items.badCode'),
    },
    {
      field: 'item-name-ar',
      label: t('items.form.nameAr'),
      message: newNameAr.trim() === '' ? t('items.badName') : null,
    },
    {
      field: 'item-category',
      label: t('items.form.category'),
      message: newCategoryId === '' ? t('items.badCategory') : null,
    },
    {
      field: 'item-months',
      label: t('items.shelf.months'),
      message:
        Number.isInteger(Number(newMonths)) && Number(newMonths) >= 1 && Number(newMonths) <= 60
          ? null
          : t('items.badMonths'),
    },
    {
      field: 'item-from',
      label: t('items.shelf.effectiveFrom'),
      message: dateIssue(newFrom, { required: true }) === null ? null : t('items.badFrom'),
    },
  ]
  const createShown = (key: 'code' | 'nameAr' | 'category' | 'months' | 'from'): string | null => {
    if (!attemptedCreate) return null
    const id = {
      code: 'item-code',
      nameAr: 'item-name-ar',
      category: 'item-category',
      months: 'item-months',
      from: 'item-from',
    }[key]
    return createFields.find((entry) => entry.field === id)?.message ?? null
  }
  const createErrors =
    attemptedCreate && createFields.some((entry) => entry.message !== null)
      ? createFields
          .filter((entry) => entry.message !== null)
          .map((entry) => ({ field: entry.field, label: entry.label, message: entry.message as string }))
      : null

  function startCreate() {
    setAttemptedCreate(false)
    setSelected(null)
    setCreating(true)
    setProblem(null)
    setNewCode('')
    setNewNameAr('')
    setNewNameEn('')
    setNewCategoryId(categories.data?.[0]?.id ?? '')
    setNewMonths('12')
    setNewFrom(todayIso())
  }

  async function submitCreate() {
    setAttemptedCreate(true)
    const code = newCode.trim().toUpperCase()
    if (createFields.some((entry) => entry.message !== null)) {
      focusFirstInvalidSoon()
      return
    }
    const shelfLife = Number(newMonths)

    setBusy(true)
    setProblem(null)
    try {
      const created = await createItem({
        code,
        nameAr: newNameAr.trim(),
        nameEn: newNameEn.trim() === '' ? undefined : newNameEn.trim(),
        categoryId: newCategoryId,
        shelfLifeMonths: shelfLife,
        effectiveFrom: newFrom,
      })
      setCreating(false)
      clearDraft('items.new')
      void loadItems()
      show(t('items.created', { name: created.item.nameAr }))
      void openEdit(created.item)
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitEdit() {
    if (selected === null) return
    const nextNameAr = nameAr.trim()
    if (nextNameAr === '') {
      setProblem(t('items.badName'))
      return
    }
    const nextNameEn = nameEn.trim() === '' ? null : nameEn.trim()
    const nextMin = minQty.trim() === '' ? null : Number(minQty)
    const minChanged = nextMin !== (selected.minQty ?? null)
    const nameChanged =
      nextNameAr !== selected.nameAr || nextNameEn !== selected.nameEn || editCategoryId !== selected.categoryId
    const nextMonths = Number(months)
    const monthsChanged = months.trim() !== '' && nextMonths !== selected.shelfLifeMonths

    if (!nameChanged && !monthsChanged && !minChanged) {
      show(t('items.nothing'))
      setProblem(null)
      return
    }
    if (monthsChanged && !Number.isInteger(nextMonths)) {
      setProblem(t('items.badMonths'))
      return
    }
    if (monthsChanged && (nextMonths < 1 || nextMonths > 60)) {
      setProblem(t('items.badMonths'))
      return
    }
    if (monthsChanged && reason.trim().length < 3) {
      setProblem(t('items.reasonNeeded'))
      return
    }
    if (minChanged && nextMin !== null && (!Number.isInteger(nextMin) || nextMin < 0)) {
      setProblem(t('items.badMin'))
      return
    }

    setBusy(true)
    setProblem(null)
    try {
      if (nameChanged || minChanged) {
        await updateItem(selected.id, {
          nameAr: nextNameAr,
          nameEn: nextNameEn,
          categoryId: editCategoryId,
          minQty: nextMin,
        })
      }
      if (monthsChanged) {
        const nextVersions = await addShelfLife(selected.id, {
          months: nextMonths,
          effectiveFrom: from,
          reason: reason.trim(),
        })
        setVersions(nextVersions)
        setReason('')
      }
      const detail = await fetchItemDetail(selected.id)
      setSelected(detail.item)
      setVersions(detail.shelfLife)
      void loadItems()
      show(t('items.saved'))
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  const shelfLifeLabel = (item: ItemRecord) =>
    item.shelfLifeMonths === null
      ? t('items.monthsNone')
      : t('items.months', { count: item.shelfLifeMonths })

  return (
    <div className="page">
      <PageHeader
        title={t('items.title')}
        sub={rows.length === 0 ? t('items.subEmpty') : t('items.sub', { count: rows.length })}
      >
        {canManage && (
          <Button variant="primary" type="button" onClick={startCreate}>
            {t('items.add')}
          </Button>
        )}
      </PageHeader>

      {/* The same rail as الأذون and التقارير: the choices sit beside the list on
          a desk and stack above it on a phone. */}
      <div className="work">
        <aside className="work-side no-print">
          <section className="panel">
            <div className="panel-body">
              <div className="side-fields">
                <label className="field">
                  <span>{t('items.search')}</span>
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t('items.searchPlaceholder')}
                  />
                </label>
                <label className="field">
                  <span>{t('items.category')}</span>
                  <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                    <option value="">{t('items.allCategories')}</option>
                    {(categories.data ?? []).map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.nameAr}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field field-inline">
                  <input
                    type="checkbox"
                    checked={showInactive}
                    onChange={(event) => setShowInactive(event.target.checked)}
                  />
                  <span>{t('items.showInactive')}</span>
                </label>
              </div>
            </div>
          </section>
        </aside>

        <div className="work-main">

        {listLoading && <Skeleton rows={5} />}
        {listProblem !== null && (
          <ErrorState title={t('items.error')} body={listProblem} onRetry={() => void loadItems()} />
        )}

        {!listLoading && listProblem === null && rows.length === 0 && !creating && (
          <EmptyState title={t('items.empty.title')} body={t('items.empty.body')} />
        )}

        {!listLoading && listProblem === null && (rows.length > 0 || creating) && (
          <div className="split split-items">
            <section className="panel">
              {rows.length === 0 ? (
                <div className="panel-body">
                  <EmptyState title={t('items.empty.title')} body={t('items.empty.body')} />
                </div>
              ) : (
              <>
              <DataTable
                caption={t('items.title')}
                rows={rows}
                rowKey={(row) => row.id}
                selectedKey={selected?.id ?? null}
                onRowClick={canManage ? (row) => void openEdit(row) : undefined}
                columns={[
                  {
                    key: 'item',
                    label: t('items.col.item'),
                    priority: 'primary',
                    render: (row) =>
                      onOpenItem === undefined ? (
                        <div>{row.nameAr}</div>
                      ) : (
                        <button
                          type="button"
                          className="link-btn"
                          onClick={(event) => {
                            event.stopPropagation()
                            onOpenItem(row.id)
                          }}
                        >
                          {row.nameAr}
                        </button>
                      ),
                    renderCard: (row) => <div>{row.nameAr}</div>,
                  },
                  {
                    key: 'code',
                    label: t('items.col.code'),
                    priority: 'secondary',
                    render: (row) => (
                      <span className="inline-note" dir="ltr">
                        {row.code}
                      </span>
                    ),
                  },
                  {
                    key: 'category',
                    label: t('items.col.category'),
                    priority: 'secondary',
                    render: (row) => row.categoryNameAr,
                  },
                  {
                    key: 'shelfLife',
                    label: t('items.col.shelfLife'),
                    priority: 'secondary',
                    render: (row) => shelfLifeLabel(row),
                  },
                  {
                    key: 'state',
                    label: t('items.col.state'),
                    priority: 'extra',
                    render: (row) =>
                      row.isActive ? (
                        <Pill tone="ok">{t('items.state.active')}</Pill>
                      ) : (
                        <Pill tone="bad">{t('items.state.stopped')}</Pill>
                      ),
                  },
                ]}
                rowActions={
                  canManage || onOpenItem !== undefined
                    ? (row) => (
                        <div className="row-actions row-actions-flush">
                          {canManage && (
                            <Button variant="ghost" size="sm" type="button" onClick={() => void openEdit(row)}>
                              {t('items.edit')}
                            </Button>
                          )}
                          {onOpenItem !== undefined && (
                            <Button variant="ghost" size="sm" type="button" onClick={() => onOpenItem(row.id)}>
                              {t('items.open')}
                            </Button>
                          )}
                        </div>
                      )
                    : undefined
                }
              />

              {/* One page at a time, so the office can walk the catalogue
                  without the list scrolling past the screen. */}
              <Pager
                state={t('items.pagerState', {
                  page,
                  pages: pageCount,
                  total: itemTotal,
                })}
                page={page}
                pageCount={pageCount}
                onPrev={() => {
                  setPage((value) => Math.max(1, value - 1))
                  window.scrollTo({ top: 0 })
                }}
                onNext={() => {
                  setPage((value) => Math.min(pageCount, value + 1))
                  window.scrollTo({ top: 0 })
                }}
              />
              </>
              )}
            </section>

            <aside className="panel split-aside">

              {creating && (
                <div className="panel-body">
                  <h3 className="panel-title">{t('items.createTitle')}</h3>
                  {attemptedCreate && createErrors !== null && (
                    <ErrorSummary
                      title={t('items.errSummary')}
                      items={createErrors}
                    />
                  )}
                  <Field
                    id="item-code"
                    label={t('items.form.code')}
                    hint={t('items.form.codeHelp')}
                    error={createShown('code')}
                    required
                  >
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
                        <NumberInput
                          {...control}
                          min={1}
                          max={60}
                          value={newMonths}
                          onChange={setNewMonths}
                          enterKeyHint="next"
                        />
                      )}
                    </Field>
                    <Field
                      id="item-from"
                      label={t('items.shelf.effectiveFrom')}
                      error={createShown('from')}
                      required
                    >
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
              )}

              {!creating && selected === null && (
                <div className="panel-body">
                  <EmptyState title={canManage ? t('items.pick') : t('items.readOnly')} />
                </div>
              )}

              {!creating && selected !== null && (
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
                        {/* The figure the bell watches: at or below it in a chamber,
                            he hears about the item. Empty means the item is not
                            watched, which is the honest default for an imported
                            catalogue that never carried a minimum. */}
                        <label className="field">
                          <span>{t('items.form.minQty')}</span>
                          <NumberInput
                            dir="ltr"
                            min={0}
                            value={minQty}
                            onChange={setMinQty}
                          />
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
                            <NumberInput
                              dir="ltr"
                              min={1}
                              max={60}
                              value={months}
                              onChange={setMonths}
                            />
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
                            <Button variant="ghost" type="button"
                              onClick={() => {
                                setOffProblem(null)
                                setConfirmOff(true)
                              }}>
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
                            <dd>{shelfLifeLabel(selected)}</dd>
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
                      <Button variant="ghost" type="button"
                        onClick={() => setLedgerLimit((current) => current + 50)}>
                        {t('items.ledger.more')}
                      </Button>
                    )}
                  </div>
                </>
              )}
            </aside>
          </div>
        )}
        </div>
      </div>

      {confirmOff && selected && (
        <div className="dialog" role="dialog" aria-modal="true">
          <div className="panel panel-narrow">
            <div className="panel-head">
              <span className="panel-title">{t('items.off.title')}</span>
            </div>
            <div className="panel-body stack-12">
              <p className="muted flush">
                {t('items.off.body')}
              </p>
              {offProblem !== null && <p className="form-error">{offProblem}</p>}
              <div className="row-actions">
                <Button variant="danger" type="button" disabled={busy} onClick={() => void stopItem()}>
                  {t('items.off.confirm')}
                </Button>
                <Button variant="ghost" type="button" onClick={() => setConfirmOff(false)}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
                        }
