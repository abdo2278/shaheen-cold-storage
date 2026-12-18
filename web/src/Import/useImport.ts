/**
 * The import screen's state: the file chosen, the preview read from it, the
 * storekeepers to link, the runs list and the three actions that change it.
 *
 * The workbook comes in as a preview first, and writes only on commit. The
 * preview reads the file, cleans every row and reports what it found, so a
 * corrected file can be read again as often as needed without touching the live
 * tables. An undo removes exactly what one run created, which is what makes a
 * trial import safe to try.
 *
 * The real workbook is company data and never leaves this machine: the screen
 * only ever holds the file the admin picks in the browser.
 */
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ApiError,
  commitImport,
  createUser,
  fetchUsers,
  fetchImportRuns,
  createImportChambers,
  previewImport,
  discardImportRun,
  undoImportRun,
  type ImportPreview,
  type ImportRunRow,
} from '../api'
import { fetchImportRun, type ImportRunDetail } from '../api-import-runs'
import { ConfirmDialog, DataTable, EmptyState, ErrorState, PageHeader, Pager, Pill, Skeleton, formatDateTime, useAsync, useToast } from '../ui'
import { Button } from '../ui'
import { errorTextFor } from '../error-messages'
import { useQuery, afterWrite } from '../query'
import { KEYS, keysFor } from '../query-keys'
import { failureText } from './helpers'

export function useImport({ canRun = false }: { canRun?: boolean }) {
  const { t, i18n } = useTranslation()
  const { show } = useToast()
  // Arabic screens show the Arabic the server sent with each item, never the
  // English the same item was written as. Nothing in the import is English-only.
  const arabic = i18n.language === 'ar'
  const fileInput = useRef<HTMLInputElement | null>(null)
  /** The chosen file's name, shown in the screen's own language: the native
   *  input prints the browser's "Choose File" and "No file chosen" instead. */
  const [chosenFile, setChosenFile] = useState<string>('')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  /** The rows the preview refused, with their sheet and row, so the owner can fix
   *  the workbook. Read from the run, not from the file again. */
  const [rejectedRows, setRejectedRows] = useState<ImportRunDetail['rejected']>([])
  /** Workbook storekeeper name -> user id. The commit refuses without it. */
  const [keeperMap, setKeeperMap] = useState<Record<string, string>>({})
  const [keeperUsers, setKeeperUsers] = useState<Array<{ id: string; username: string; fullName: string }>>([])
  /** A user created from this screen: its temporary password is shown once. */
  const [newKeeper, setNewKeeper] = useState<{ username: string; password: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const [runsPage, setRunsPage] = useState(1)
  const RUNS_PAGE = 30
  const runs = useQuery(`${KEYS.importRuns}:${runsPage}`, useCallback(() => fetchImportRuns({ page: runsPage }), [runsPage]))
  const runRows = runs.data?.rows ?? []
  const runTotal = runs.data?.total ?? 0
  const runsPageCount = Math.max(1, Math.ceil(runTotal / RUNS_PAGE))

  // سجل الاستيراد: a run you can open. The list says which files came in; this
  // says what one of them did, so a rejected row can be traced to its sheet and
  // row number without opening the workbook again.
  const [openRunId, setOpenRunId] = useState<string | null>(null)
  const [runDetail, setRunDetail] = useState<ImportRunDetail | null>(null)
  const [runProblem, setRunProblem] = useState<string | null>(null)
  const [runLoading, setRunLoading] = useState(false)

  async function openRun(runId: string) {
    if (openRunId === runId) {
      setOpenRunId(null)
      setRunDetail(null)
      setRunProblem(null)
      return
    }
    setOpenRunId(runId)
    setRunDetail(null)
    setRunProblem(null)
    setRunLoading(true)
    try {
      setRunDetail(await fetchImportRun(runId))
    } catch (failure) {
      setRunProblem(errorTextFor(failure))
    } finally {
      setRunLoading(false)
    }
  }

  async function readFile() {
    const file = fileInput.current?.files?.[0]
    if (file === undefined) {
      setProblem(t('import.pickFile'))
      return
    }
    setBusy(true)
    setProblem(null)
    setPreview(null)
    try {
      const result = await previewImport(file)
      setPreview(result)
      setRejectedRows([])
      setKeeperMap({})
      setNewKeeper(null)
      if (result.storekeepers.length > 0) await loadKeepers(result.storekeepers.map((keeper) => keeper.name))
      if (result.counts.rejectedMovements + result.counts.rejectedBatches > 0) {
        try {
          setRejectedRows((await fetchImportRun(result.runId)).rejected)
        } catch {
          /* the run detail is a convenience: without it the counts still show */
        }
      }
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  /**
   * The users a workbook name can be linked to, with the link made already for a
   * name that matches a user's full name: that user IS that storekeeper.
   */
  async function loadKeepers(names: string[]) {
    try {
      const result = await fetchUsers({ active: true })
      const rows = result.data.map((row) => ({ id: row.id, username: row.username, fullName: row.fullName }))
      setKeeperUsers(rows)
      const linked: Record<string, string> = {}
      for (const name of names) {
        const match = rows.find((row) => row.fullName.trim() === name.trim())
        if (match !== undefined) linked[name] = match.id
      }
      setKeeperMap(linked)
    } catch {
      setKeeperUsers([])
    }
  }

  /** A storekeeper from the file who has no user yet: one press, named as the file names him. */
  async function createKeeper(name: string) {
    setBusy(true)
    setProblem(null)
    try {
      const username = `keeper-${Math.random().toString(36).slice(2, 8)}`
      const made = await createUser({ username, fullName: name, role: 'storekeeper', warehouseIds: [] })
      setKeeperUsers((previous) => [...previous, { id: made.user.id, username: made.user.username, fullName: name }])
      setKeeperMap((previous) => ({ ...previous, [name]: made.user.id }))
      if (made.temporaryPassword !== undefined) setNewKeeper({ username: made.user.username, password: made.temporaryPassword })
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  async function addChambers() {
    if (preview === null) return
    setBusy(true)
    setProblem(null)
    try {
      const made = await createImportChambers(preview.runId)
      show(t('import.chambers.added', { count: made.created.length }))
      // The rows were cleaned against the old register: read the same file again.
      const file = fileInput.current?.files?.[0]
      if (file !== undefined) setPreview(await previewImport(file))
      else setPreview(null)
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  async function commit(partial: boolean) {
    if (preview === null) return
    setBusy(true)
    setProblem(null)
    try {
      await commitImport(preview.token, partial, keeperMap)
      show(t('import.committed'))
      afterWrite('import.commit', keysFor('import.commit'))
      setPreview(null)
      if (fileInput.current !== null) fileInput.current.value = ''
      setChosenFile('')
      runs.reload()
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  /**
   * تراجع and حذف both asked with `window.confirm`, which the browser draws and
   * which no screen can style or read out the way the rest of the app does. The
   * question is now the shared ConfirmDialog, and the work still starts only
   * when it is confirmed.
   */
  const [pending, setPending] = useState<{ kind: 'undo' | 'discard'; run: ImportRunRow } | null>(null)

  async function undo(run: ImportRunRow) {
    setBusy(true)
    setProblem(null)
    try {
      await undoImportRun(run.id)
      show(t('import.undone'))
      afterWrite('import.undo', keysFor('import.undo'))
      runs.reload()
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  /**
   * حذف: removing an attempt that wrote nothing - the early uploads that came
   * back with errors and stayed in the list. A committed run is refused by the
   * server and keeps the تراجع action instead.
   */
  async function discard(run: ImportRunRow) {
    setBusy(true)
    setProblem(null)
    try {
      await discardImportRun(run.id)
      show(t('import.deleted'))
      afterWrite('import.discard', keysFor('import.discard'))
      if (openRunId === run.id) setOpenRunId(null)
      runs.reload()
    } catch (failure) {
      setProblem(failureText(failure, t))
    } finally {
      setBusy(false)
    }
  }

  /** The refused rows as a file he can open in Excel, with the row numbers. */
  function downloadRejected() {
    const header = [t('import.detail.kind'), t('import.detail.sheet'), t('import.detail.row'), t('import.detail.reason')]
    const lines = rejectedRows.map((row) => [
      t(`import.detail.kindValue.${row.kind}`, { defaultValue: row.kind }),
      row.sheet,
      String(row.rowNo),
      (arabic ? (row.reasonAr ?? row.reason) : row.reason) ?? '',
    ])
    const csv = [header, ...lines]
      .map((cells) => cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\r\n')
    // A byte-order mark, so Excel opens the Arabic as Arabic and not as boxes.
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `rejected-${preview?.fileName ?? 'import'}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }


  return {
    t, i18n, arabic, fileInput, chosenFile, setChosenFile, preview, setPreview,
    rejectedRows, setRejectedRows, keeperMap, setKeeperMap, keeperUsers, setKeeperUsers,
    newKeeper, setNewKeeper, busy, setBusy, problem, setProblem,
    runsPage, setRunsPage, runs, runRows, runTotal, runsPageCount,
    openRunId, setOpenRunId, runDetail, setRunDetail, runProblem, setRunProblem, runLoading,
    openRun, readFile, loadKeepers, createKeeper, addChambers, commit, pending, setPending,
    undo, discard, downloadRejected, canRun,
  }
}

export type ImportState = ReturnType<typeof useImport>
