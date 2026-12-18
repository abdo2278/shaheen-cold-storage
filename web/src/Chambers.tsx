/**
 * العنابر: every chamber, and what one chamber holds.
 *
 * The list is the list of chambers, not the list of chambers that happen to hold
 * stock: an empty chamber is a row with zeros and its detail says plainly that
 * there is nothing in it. That is the whole point of the screen, because the
 * stock table answers "what is where", and this one answers "what is in there".
 *
 * The drill-down is one chamber: its items with cartons, batch count and the
 * expiry band each quantity falls in, then the movements that touched it.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  createBatch,
  createChamber,
  createItem,
  fetchCategories,
  fetchBatchesFor,
  fetchChamberContents,
  fetchChamberMovements,
  fetchChamberRows,
  fetchItemOptions,
  postAdjustment,
  reverseMovement,
  updateChamber,
  type BatchView,
  type ChamberItem,
  type ChamberMovement,
  type ChamberRow,
} from './api'
import { bandTone, worstBand } from './bands'
import { CategoryAdd } from './CategoryAdd'
import { DataTable, DateField, EmptyState, ErrorState, ForbiddenNotice, PageHeader, Pill, Qty, Skeleton, formatDate, useAsync, NumberInput, useToast } from './ui'
import { Button } from './ui'
import { errorTextFor } from './error-messages'
import { useQuery, afterWrite } from './query'
import { KEYS, LOOKUP, keysFor } from './query-keys'

type Row = ChamberRow & {
  totals?: { cartons: string; items: number; batches: number; bands: Record<string, string> }
}

function cartons(value: string | number | undefined): string {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? String(Number(number.toFixed(3))) : '0'
}

/** Today in the local calendar, which is the date a paper record carries. */
function todayIso(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

type Mode = 'detail' | 'add' | 'addItem' | 'rename' | 'stop' | 'adjust' | 'reverse'

/** The movement's own kind, in the reader's language, for the rows with no permit. */
function movementTypeLabel(
  t: (key: string) => string,
  i18n: { exists: (key: string) => boolean },
  type: string,
): string {
  const key = `movements.type.${type}`
  return i18n.exists(key) ? t(key) : type
}

export function Chambers({
  canManage,
  canReceive = false,
  canAdjust = false,
  canReverse = false,
  onEditItem,
}: {
  canManage: boolean
  /** Receiving goods (batch.create): the keeper's own job. It does not let him
   *  invent an item, so the new-item fields stay behind canManage. */
  canReceive?: boolean
  canAdjust?: boolean
  canReverse?: boolean
  /** Hand one item to the items screen, where its name, category and shelf life live. */
  onEditItem?: (itemId: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { show } = useToast()
  const list = useQuery(KEYS.chambers, useCallback(() => fetchChamberRows() as Promise<Row[]>, []))
  const [openId, setOpenId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('detail')
  const [addCode, setAddCode] = useState('')
  const [addName, setAddName] = useState('')
  const [addCategory, setAddCategory] = useState('')
  const [addExisting, setAddExisting] = useState('')
  const [itemSearch, setItemSearch] = useState('')
  const [addMonths, setAddMonths] = useState('12')
  const [addProduction, setAddProduction] = useState(todayIso())
  const [addCartons, setAddCartons] = useState('')
  const [addProblem, setAddProblem] = useState<string | null>(null)
  const categories = useQuery(LOOKUP.categories, useCallback(() => fetchCategories(), []))
  const [adjustItem, setAdjustItem] = useState<ChamberItem | null>(null)
  const [adjustBatches, setAdjustBatches] = useState<BatchView[]>([])
  const [adjustBatchId, setAdjustBatchId] = useState('')
  const [adjustDelta, setAdjustDelta] = useState('')
  const [adjustReason, setAdjustReason] = useState('')
  const [reverseTarget, setReverseTarget] = useState<ChamberMovement | null>(null)
  const [reverseReason, setReverseReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const [draftCode, setDraftCode] = useState('')
  const [draftName, setDraftName] = useState('')

  const rows = list.data ?? []
  const open = rows.find((row) => row.id === openId) ?? null

  const itemOptions = useQuery(LOOKUP.items, useCallback(() => fetchItemOptions(), []))
  /* The list he picks from: every item the warehouse already knows, narrowed by
     what he types, so adding a second batch to an existing item is one choice. */
  const itemChoices = (itemOptions.data ?? []).filter((option) => {
    const needle = itemSearch.trim().toLowerCase()
    if (needle === '') return true
    return option.nameAr.toLowerCase().includes(needle) || option.code.toLowerCase().includes(needle)
  })

  const detail = useAsync(
    useCallback(() => {
      if (openId === null) return Promise.resolve(null)
      return Promise.all([fetchChamberContents(openId), fetchChamberMovements(openId, 8)])
    }, [openId]),
  )

  useEffect(() => {
    setMode('detail')
    setProblem(null)
  }, [openId])

  function startAdd() {
    setOpenId(null)
    setMode('add')
    setDraftCode('')
    setDraftName('')
    setProblem(null)
  }

  function startRename(row: Row) {
    setMode('rename')
    setDraftName(row.nameAr)
    setProblem(null)
  }

  async function submitAdd() {
    setBusy(true)
    setProblem(null)
    try {
      await createChamber({ code: draftCode.trim().toUpperCase(), nameAr: draftName.trim(), sortOrder: rows.length + 1 })
      show(t('chambers.created', { name: draftName.trim() }))
      afterWrite('chamber.create', keysFor('chamber.create'))
      setMode('detail')
      list.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitRename() {
    if (open === null) return
    setBusy(true)
    setProblem(null)
    try {
      await updateChamber(open.id, { nameAr: draftName.trim() })
      show(t('chambers.renamed'))
      afterWrite('chamber.rename', keysFor('chamber.rename'))
      setMode('detail')
      list.reload()
      detail.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitToggle() {
    if (open === null) return
    setBusy(true)
    setProblem(null)
    try {
      await updateChamber(open.id, { isActive: !open.isActive })
      show(open.isActive ? t('chambers.stopped') : t('chambers.restored'))
      afterWrite('chamber.toggle', keysFor('chamber.toggle'))
      setMode('detail')
      list.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  function openAddItem() {
    setAddCode('')
    setAddName('')
    setAddCategory('')
    setAddMonths('12')
    setAddProduction(todayIso())
    setAddCartons('')
    setAddExisting('')
    setItemSearch('')
    setAddProblem(null)
    setMode('addItem')
  }

  /**
   * A new item and its first cartons in one go: the item through POST /items,
   * then a batch here with an opening quantity, which is the one path that
   * writes a real inbound movement. Nothing is ever written straight into a
   * balance, so the ledger stays the only place stock comes from.
   */
  async function submitAddItem() {
    if (open === null) return
    // An existing item needs only its batch: the item record already carries the
    // shelf life the expiry is computed from.
    const existing = addExisting !== ''
    if (existing) {
      if (addCartons.trim() === '') {
        setAddProblem(t('chambers.addItem.existingMissing'))
        return
      }
    } else if (addCode.trim() === '' || addName.trim() === '' || addCategory === '' || addCartons.trim() === '') {
      setAddProblem(t('chambers.addItem.missing'))
      return
    }
    setBusy(true)
    setAddProblem(null)
    let createdCode = ''
    try {
      let itemId = addExisting
      if (!existing) {
        const created = await createItem({
          code: addCode.trim().toUpperCase(),
          nameAr: addName.trim(),
          categoryId: addCategory,
          shelfLifeMonths: Number(addMonths),
          effectiveFrom: addProduction,
        })
        createdCode = created.item.code
        itemId = created.item.id
      }
      await createBatch({
        warehouseId: open.id,
        itemId,
        productionDate: addProduction,
        openingQty: Number(addCartons),
      })
      setMode('detail')
      detail.reload()
      list.reload()
    } catch (error) {
      const message = errorTextFor(error)
      setAddProblem(
        createdCode === '' ? message : t('chambers.addItem.itemOnly', { code: createdCode, error: message }),
      )
    } finally {
      setBusy(false)
    }
  }

  async function startAdjust(item: ChamberItem) {
    setAdjustItem(item)
    setAdjustBatchId('')
    setAdjustDelta('')
    setAdjustReason('')
    setProblem(null)
    setMode('adjust')
    if (open === null) return
    try {
      setAdjustBatches(await fetchBatchesFor(item.itemId, open.id))
    } catch (failure) {
      setProblem(errorTextFor(failure))
    }
  }

  async function submitAdjust() {
    if (adjustBatchId === '' || adjustDelta === '' || adjustReason.trim().length < 3) {
      setProblem(t('chambers.adjust.missing'))
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await postAdjustment({
        batchId: adjustBatchId,
        qtyDelta: Number(adjustDelta),
        reason: adjustReason.trim(),
        movementDate: todayIso(),
      })
      setMode('detail')
      detail.reload()
      list.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  async function submitReverse() {
    if (reverseTarget === null || reverseReason.trim().length < 3) {
      setProblem(t('chambers.adjust.missing'))
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await reverseMovement(reverseTarget.id, reverseReason.trim())
      setMode('detail')
      setReverseReason('')
      detail.reload()
      list.reload()
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  if (list.forbidden) return <ForbiddenNotice />

  const addForm = (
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
                  <Button variant="primary" type="button"
                    disabled={busy || draftCode.trim().length < 2 || draftName.trim().length === 0}
                    onClick={() => void submitAdd()}>
                    {t('chambers.form.save')}
                  </Button>
                  <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
                    {t('common.cancel')}
                  </Button>
                </div>
              </div>
  )

  const holding = rows.filter((row) => Number(row.totals?.cartons ?? 0) > 0).length

  return (
    <div className="page">
      <PageHeader
        title={t('chambers.title')}
        sub={t('chambers.sub', { count: rows.length, holding })}
      >
        {canManage && (
          <Button variant="primary" type="button" onClick={startAdd}>
            {t('chambers.add')}
          </Button>
        )}
      </PageHeader>

      {list.loading && <Skeleton rows={5} />}
      {list.error && <ErrorState title={t('chambers.error')} body={list.error} onRetry={list.reload} />}

      {!list.loading && !list.error && rows.length === 0 && (
        <div className="split split-chambers">
          <section className="panel">
            <div className="panel-body">
              <EmptyState title={t('chambers.none.title')} body={t('chambers.none.body')} />
            </div>
          </section>
          <aside className="panel split-aside">
            {mode === 'add' ? (
              addForm
            ) : (
              <div className="panel-body">
                <EmptyState title={t('chambers.pick')} />
              </div>
            )}
          </aside>
        </div>
      )}

      {!list.loading && rows.length > 0 && (
        <div className="split split-chambers">
          <section className="panel">
            <DataTable
              caption={t('chambers.title')}
              rows={rows}
              rowKey={(row) => row.id}
              selectedKey={openId}
              onRowClick={(row) => setOpenId(row.id)}
              columns={[
                {
                  key: 'code',
                  label: t('chambers.col.code'),
                  priority: 'primary',
                  render: (row) => (
                    <span className="strong" dir="ltr">
                      {row.code}
                    </span>
                  ),
                },
                {
                  key: 'name',
                  label: t('chambers.col.name'),
                  priority: 'secondary',
                  render: (row) => row.nameAr,
                },
                {
                  key: 'items',
                  label: t('chambers.col.items'),
                  priority: 'extra',
                  numeric: true,
                  render: (row) => {
                    const empty = Number(row.totals?.cartons ?? 0) === 0
                    return empty ? '—' : row.totals?.items
                  },
                },
                {
                  key: 'cartons',
                  label: t('chambers.col.cartons'),
                  priority: 'secondary',
                  numeric: true,
                  render: (row) => {
                    const empty = Number(row.totals?.cartons ?? 0) === 0
                    return empty ? '—' : <Qty value={row.totals?.cartons ?? 0} />
                  },
                },
                {
                  key: 'batches',
                  label: t('chambers.col.batches'),
                  priority: 'extra',
                  numeric: true,
                  render: (row) => {
                    const empty = Number(row.totals?.cartons ?? 0) === 0
                    return empty ? '—' : row.totals?.batches
                  },
                },
                {
                  key: 'freshness',
                  label: t('chambers.col.freshness'),
                  priority: 'secondary',
                  render: (row) => {
                    const band = worstBand(row.totals?.bands)
                    const empty = Number(row.totals?.cartons ?? 0) === 0
                    return empty ? (
                      <span className="inline-note">{t('chambers.empty.short')}</span>
                    ) : (
                      <Pill tone={bandTone(band)}>{t(`bandValue.${band}`, { defaultValue: band ?? '' })}</Pill>
                    )
                  },
                },
                {
                  key: 'state',
                  label: t('chambers.col.state'),
                  priority: 'extra',
                  render: (row) =>
                    row.isActive ? (
                      <Pill tone="ok">{t('chambers.state.active')}</Pill>
                    ) : (
                      <Pill tone="bad">{t('chambers.state.stopped')}</Pill>
                    ),
                },
              ]}
            />
          </section>

          <aside className="panel split-aside">
            {mode === 'add' && addForm}

            {mode !== 'add' && open === null && (
              <div className="panel-body">
                <EmptyState title={t('chambers.pick')} />
              </div>
            )}

            {mode !== 'add' && open !== null && (
              <>
                <div className="panel-head">
                  <span className="panel-title" dir="ltr">
                    {open.code}
                  </span>
                  <span className="inline-note">{open.nameAr}</span>
                </div>
                <div className="panel-body">
                  {mode === 'rename' && (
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
                  )}

                  {mode === 'stop' && (
                    <>
                      <p className="muted">
                        {open.isActive ? t('chambers.stop.body') : t('chambers.start.body')}
                      </p>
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
                  )}

                  {mode === 'addItem' && (
                    <>
                      {/* An item the warehouse already holds needs only a new
                          batch: he picks it here, and the code, name and
                          category fields go away. */}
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
                          {/* A storekeeper receives an item the warehouse already
                              knows. Creating one is the admin's call, so the
                              new-item entry is not offered to him at all. */}
                          {canManage && <option value="">{t('chambers.addItem.newItem')}</option>}
                          {!canManage && <option value="" disabled>{t('chambers.receive.pick')}</option>}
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
                          {(categories.data ?? []).length === 0 && (
                            <p className="inline-note">{t('categoryAdd.none')}</p>
                          )}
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
                          <span>{t('chambers.addItem.production')}</span>
                          <DateField value={addProduction} onChange={setAddProduction} />
                        </label>
                        {addExisting === '' && (
                          <label className="field">
                            <span>{t('items.shelf.months')}</span>
                            <NumberInput
                              dir="ltr"
                              min={1}
                              max={60}
                              value={addMonths}
                              onChange={setAddMonths}
                            />
                          </label>
                        )}
                      </div>
                      <label className="field">
                        <span>{t('chambers.addItem.cartons')}</span>
                        <input
                          dir="ltr"
                          inputMode="decimal"
                          value={addCartons}
                          onChange={(event) => setAddCartons(event.target.value)}
                        />
                      </label>
                      {addProblem !== null && <p className="form-error">{addProblem}</p>}
                      <div className="row-actions">
                        <Button variant="primary" type="button"
                          disabled={busy || (!canManage && addExisting === '')}
                          onClick={() => void submitAddItem()}>
                          {addExisting === ''
                            ? t('chambers.addItem.submit')
                            : t('chambers.addItem.submitBatch')}
                        </Button>
                        <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
                          {t('common.cancel')}
                        </Button>
                      </div>
                    </>
                  )}

                  {mode === 'adjust' && (
                    <>
                      <p className="muted">{t('chambers.adjust.help')}</p>
                      <p className="sub-title">{adjustItem?.itemNameAr}</p>
                      {adjustBatches.length === 0 ? (
                        <div className="notice">{t('chambers.adjust.noBatch')}</div>
                      ) : (
                        <label className="field">
                          <span>{t('chambers.adjust.batch')}</span>
                          <select value={adjustBatchId} onChange={(event) => setAdjustBatchId(event.target.value)}>
                            <option value="">—</option>
                            {adjustBatches.map((batch) => (
                              <option key={batch.batchId} value={batch.batchId}>
                                {formatDate(batch.productionDate)} · {formatDate(batch.expiryDate)} ·{' '}
                                <Qty value={batch.availableQty} />
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="field">
                        <span>{t('chambers.adjust.delta')}</span>
                        <NumberInput
                          inputMode="decimal"
                          dir="ltr"
                          value={adjustDelta}
                          onChange={setAdjustDelta}
                        />
                      </label>
                      <label className="field">
                        <span>{t('chambers.adjust.reason')}</span>
                        <input value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} />
                      </label>
                      {problem && <p className="form-error">{problem}</p>}
                      <div className="row-actions">
                        <Button variant="primary" type="button" disabled={busy} onClick={() => void submitAdjust()}>
                          {t('chambers.adjust.submit')}
                        </Button>
                        <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
                          {t('common.cancel')}
                        </Button>
                      </div>
                    </>
                  )}

                  {mode === 'reverse' && (
                    <>
                      <p className="muted">{t('chambers.reverseHelp')}</p>
                      {reverseTarget && (
                        <dl className="kv">
                          <div>
                            <dt>{t('chambers.col.nearest')}</dt>
                            <dd dir="ltr">{formatDate(reverseTarget.movementDate)}</dd>
                          </div>
                          <div>
                            <dt>{t('chambers.col.cartons')}</dt>
                            <dd className="num">{cartons(reverseTarget.qtyDelta)}</dd>
                          </div>
                          <div>
                            <dt>{t('chambers.col.item')}</dt>
                            <dd>{reverseTarget.itemNameAr}</dd>
                          </div>
                        </dl>
                      )}
                      <label className="field">
                        <span>{t('chambers.reverseReason')}</span>
                        <input value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} />
                      </label>
                      {problem && <p className="form-error">{problem}</p>}
                      <div className="row-actions">
                        <Button variant="primary" type="button" disabled={busy} onClick={() => void submitReverse()}>
                          {t('chambers.reverseSubmit')}
                        </Button>
                        <Button variant="ghost" type="button" onClick={() => setMode('detail')}>
                          {t('common.cancel')}
                        </Button>
                      </div>
                    </>
                  )}

                  {mode === 'detail' && (
                    <>
                      {detail.loading && <Skeleton rows={3} />}
                      {detail.error && (
                        <ErrorState title={t('chambers.error')} body={detail.error} onRetry={detail.reload} />
                      )}
                      {detail.data && (
                        <>
                          {/* Three figures, three columns: as a two-column grid
                              the third one dropped to its own row under a
                              41px label, which read as a broken table. */}
                          <dl className="kv chamber-totals">
                            <div>
                              <dt>{t('chambers.col.cartons')}</dt>
                              <dd className="num">{cartons(detail.data[0]?.totals.cartons)}</dd>
                            </div>
                            <div>
                              <dt>{t('chambers.col.items')}</dt>
                              <dd className="num">{detail.data[0]?.totals.items ?? 0}</dd>
                            </div>
                            <div>
                              <dt>{t('chambers.col.batches')}</dt>
                              <dd className="num">{detail.data[0]?.totals.batches ?? 0}</dd>
                            </div>
                          </dl>

                          {(canManage || canReceive) && (
                            <div className="row-actions row-actions-spaced">
                              <Button variant="primary" type="button" onClick={openAddItem}>
                                {canManage ? t('chambers.addItem.open') : t('chambers.receive.open')}
                              </Button>
                              {canManage && (
                              <>
                              <Button variant="ghost" type="button" onClick={() => startRename(open)}>
                                {t('chambers.rename')}
                              </Button>
                              <button
                                type="button"
                                className={`btn ${open.isActive ? 'btn-ghost btn-danger-text' : 'btn-ghost'}`}
                                onClick={() => setMode('stop')}
                              >
                                {open.isActive ? t('chambers.stop.action') : t('chambers.start.action')}
                              </button>
                              </>
                              )}
                            </div>
                          )}

                          {(detail.data[0]?.items.length ?? 0) === 0 ? (
                            <div className="notice notice-spaced">
                              {t('chambers.empty.body')}
                            </div>
                          ) : (
                            <>
                            {/* One list at every width. The panel this sits in
                                is 312px on a phone and 480px at its widest, which
                                is narrower than the six columns the table needed:
                                the table was cut off at the panel's edge with no
                                way to reach the last two columns. The same facts
                                now stack under their own column headings, so
                                nothing is hidden and nothing scrolls sideways. */}
                            <div className="chamber-items-scroll">
                            <ul className="list-plain chamber-items">
                              {detail.data[0]?.items.map((item: ChamberItem) => {
                                const band = worstBand(item.bands)
                                return (
                                  <li key={item.itemId}>
                                    <div className="ci-head">
                                      <span className="ci-name">{item.itemNameAr}</span>
                                      <span className="ci-code inline-note" dir="ltr">
                                        {item.itemCode}
                                      </span>
                                    </div>
                                    <dl className="ci-facts">
                                      <div>
                                        <dt>{t('chambers.col.cartons')}</dt>
                                        <dd className="num">
                                          <Qty value={item.cartons} />
                                        </dd>
                                      </div>
                                      <div>
                                        <dt>{t('chambers.col.batches')}</dt>
                                        <dd className="num">{item.batches}</dd>
                                      </div>
                                      <div>
                                        <dt>{t('chambers.col.freshness')}</dt>
                                        <dd>
                                          <Pill tone={bandTone(band)}>
                                            {t(`bandValue.${band}`, { defaultValue: band ?? '' })}
                                          </Pill>
                                        </dd>
                                      </div>
                                      <div>
                                        <dt>{t('chambers.col.nearest')}</dt>
                                        <dd className="num" dir="ltr">
                                          {item.nearestExpiry ? formatDate(item.nearestExpiry) : '—'}
                                        </dd>
                                      </div>
                                    </dl>
                                    {canManage && (
                                      <div className="row-actions no-print">
                                        <Button variant="ghost" size="sm" type="button"
                                          onClick={() => void startAdjust(item)}>
                                          {t('chambers.adjust.action')}
                                        </Button>
                                        {onEditItem !== undefined && (
                                          <Button variant="ghost" size="sm" type="button"
                                            onClick={() => onEditItem(item.itemId)}>
                                            {t('chambers.itemEdit.action')}
                                          </Button>
                                        )}
                                      </div>
                                    )}
                                  </li>
                                )
                              })}
                            </ul>
                            </div>
                            </>
                          )}

                          <h4 className="sub-title">{t('chambers.movements')}</h4>
                          {(detail.data[1]?.length ?? 0) === 0 ? (
                            <p className="muted">{t('chambers.movementsEmpty')}</p>
                          ) : (
                            <ul className="list-plain">
                              {detail.data[1]?.map((movement: ChamberMovement) => (
                                <li key={movement.id} className={canReverse ? 'list-with-action' : undefined}>
                                  <span className="num" dir="ltr">
                                    {formatDate(movement.movementDate)}
                                  </span>
                                  <span>{movement.itemNameAr}</span>
                                  <span className="num" dir="ltr">
                                    {cartons(movement.qtyDelta)}
                                  </span>
                                  <span className="inline-note">
                                    {movement.permitNo
                                      ? t('chambers.permit', { no: movement.permitNo })
                                      : /* An opening balance and a count settlement
                                           both arrive with no permit on them, and
                                           "no permit" alone read as a mistake
                                           somebody had to fix. Say what it was. */
                                        `${movementTypeLabel(t, i18n, movement.type)} · ${t('chambers.noPermit')}`}
                                  </span>
                                  {canReverse && (
                                    <Button variant="ghost" size="sm" type="button"
                                      onClick={() => {
                                        setReverseTarget(movement)
                                        setReverseReason('')
                                        setProblem(null)
                                        setMode('reverse')
                                      }}>
                                      {t('chambers.reverseAction')}
                                    </Button>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}

                        </>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
