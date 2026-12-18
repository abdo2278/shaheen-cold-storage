/**
 * The chamber list and the one chamber open on it: the rows, the drill-down read
 * (contents and the last movements), the panel's mode, and the three header
 * actions — add, rename, stop or restore.
 *
 * The list is the list of chambers, not the list of chambers that hold stock: an
 * empty chamber is a row with zeros and its detail says plainly that there is
 * nothing in it.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  createChamber,
  fetchCategories,
  fetchChamberContents,
  fetchChamberMovements,
  fetchChamberRows,
  updateChamber,
} from '../api'
import { useAsync, useToast } from '../ui'
import { useQuery, afterWrite } from '../query'
import { KEYS, LOOKUP, keysFor } from '../query-keys'
import { errorTextFor } from '../error-messages'
import { todayIso, type Mode, type Row } from './helpers'

export function useChamberList() {
  const { t } = useTranslation()
  const { show } = useToast()

  const list = useQuery(KEYS.chambers, useCallback(() => fetchChamberRows() as Promise<Row[]>, []))
  const [openId, setOpenId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('detail')
  const [draftCode, setDraftCode] = useState('')
  const [draftName, setDraftName] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const categories = useQuery(LOOKUP.categories, useCallback(() => fetchCategories(), []))

  const rows = list.data ?? []
  const open = rows.find((row) => row.id === openId) ?? null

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

  /** Open one door: the chamber is the screen on a phone, the panel on a desk. */
  function openChamber(id: string): void {
    setOpenId(id)
    setMode('detail')
    setProblem(null)
  }

  /** Back to the wall. */
  function close(): void {
    setOpenId(null)
    setMode('detail')
  }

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

  return {
    list,
    rows,
    openId,
    setOpenId,
    openChamber,
    close,
    open,
    detail,
    mode,
    setMode,
    draftCode,
    setDraftCode,
    draftName,
    setDraftName,
    categories,
    busy,
    problem,
    setProblem,
    startAdd,
    startRename,
    submitAdd,
    submitRename,
    submitToggle,
    /** The list read again after a batch or an adjustment lands. */
    reloadAll: () => {
      detail.reload()
      list.reload()
    },
    today: todayIso(),
  }
}

export type ChamberList = ReturnType<typeof useChamberList>
