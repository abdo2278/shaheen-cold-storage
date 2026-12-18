/**
 * الاستيراد: the workbook comes in as a preview first, and writes only on commit.
 *
 * The preview reads the file, cleans every row and reports what it found, so a
 * corrected file can be read again as often as needed without touching the live
 * tables. The commit writes once. An undo removes exactly what one run created,
 * which is what makes a trial import safe to try.
 *
 * The real workbook is company data and never leaves this machine: the screen
 * only ever holds the file the admin picks in the browser.
 *
 * The screen is two panels and one question; the state behind them is
 * `useImport`.
 */
import { useTranslation } from 'react-i18next'
import { ConfirmDialog, PageHeader } from '../ui'
import { PreviewPanel } from './PreviewPanel'
import { RunsPanel } from './RunsPanel'
import { useImport } from './useImport'

export function Import({ canRun = false }: { canRun?: boolean }) {
  const { t } = useTranslation()
  const s = useImport({ canRun })

  return (
    <div className="page">
      <PageHeader title={t('import.title')} sub={t('import.sub')} />

      <PreviewPanel s={s} />
      <RunsPanel s={s} />

      <ConfirmDialog
        open={s.pending !== null}
        danger
        title={s.pending?.kind === 'undo' ? t('import.undo') : t('import.deleteLabel')}
        body={
          s.pending === null
            ? undefined
            : s.pending.kind === 'undo'
              ? t('import.undoConfirm', { file: s.pending.run.fileName })
              : t('import.deleteConfirm', { file: s.pending.run.fileName })
        }
        confirmLabel={s.pending?.kind === 'undo' ? t('import.undo') : t('import.deleteLabel')}
        busy={s.busy}
        onCancel={() => s.setPending(null)}
        onConfirm={() => {
          const ask = s.pending
          if (ask === null) return
          s.setPending(null)
          if (ask.kind === 'undo') void s.undo(ask.run)
          else void s.discard(ask.run)
        }}
      />
    </div>
  )
}
