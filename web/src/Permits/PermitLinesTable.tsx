/**
 * The permit's lines, as printed: chamber, item, quantity, date.
 *
 * A draft's line can be taken off again, and that button sits in the line's own
 * last cell: a column of its own made the narrow drawer scroll sideways.
 */
import { useTranslation } from 'react-i18next'
import { ScrollBox, formatDate, formatQty, roleName } from '../ui'
import type { PermitDetail } from './usePermitDetail'

export function PermitLinesTable({ permit, canWrite }: { permit: PermitDetail; canWrite: boolean }) {
  const { t } = useTranslation()
  const { detail, busy, dropLine } = permit
  if (detail === null || detail.lines.length === 0) return null

  return (
    <ScrollBox>
      <table className="data-table permits-lines table-spaced">
        <thead>
          <tr>
            <th>{t('permits.col.chamber')}</th>
            <th>{t('permits.col.item')}</th>
            <th className="num">{t('permits.col.qty')}</th>
            <th>{t('permits.col.date')}</th>
          </tr>
        </thead>
        <tbody>
          {detail.lines.map((line) => (
            <tr key={line.id} className="row-static">
              <td dir="ltr">{line.chamberCode}</td>
              <td>
                <div>{line.itemNameAr}</div>
                <div className="inline-note" dir="ltr">
                  {line.itemCode}
                </div>
                <div className="inline-note">
                  {t('permits.lineProduced', { date: line.productionDate ?? '—' })}
                  {' · '}
                  {t('permits.lineExpires', { date: line.expiryDate ?? '—' })}
                </div>
              </td>
              <td className="num" dir="ltr">
                {formatQty(line.qty)}
              </td>
              <td dir="ltr">
                {line.lineDate === null ? '—' : formatDate(line.lineDate)}
                {line.storekeeperName ? (
                  <div className="inline-note" dir="rtl">
                    {t('permits.lineBy', { name: roleName(t, line.storekeeperName) })}
                  </div>
                ) : null}
                {/* The removal sits in the line's own last cell: a column of its
                    own made the narrow drawer scroll. */}
                {canWrite && detail.permit.status === 'draft' && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm line-drop no-print"
                    disabled={busy}
                    onClick={() => void dropLine(line.id)}
                  >
                    {t('permits.removeLine')}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  )
}
