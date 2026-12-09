/**
 * ورقة الجرد: the sheet the counter carries into the chamber.
 *
 * One row per batch, in the same order the count screen shows them, so the
 * numbers typed back land on the line the counter wrote. The sheet is blind: it
 * carries no book balance, and the endpoint behind the blank sheet does not send
 * one either, so a balance cannot be copied off the paper or read from the page.
 *
 * A4 portrait, right to left, rows tall enough to write in, and the table header
 * repeats on every page the browser makes. Nothing here is fetched: the caller
 * hands over the lines it already has, which is what keeps the paper and the
 * screen in step.
 */
import { useTranslation } from 'react-i18next'
import { formatDate } from './ui'

export type SheetLine = {
  batchId: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
}

export type SheetMeta = {
  chamberNameAr: string
  chamberCode: string
  /** The count this sheet belongs to, or the words for a sheet with none. */
  countLabel: string
  date: string
}

export function CountSheet({ meta, lines }: { meta: SheetMeta; lines: SheetLine[] }) {
  const { t } = useTranslation()
  return (
    <div className="sheet-scroll">
    <section className="count-sheet">
      <div className="print-head">
        <div className="print-brand">{t('app.name')}</div>
        <div className="print-title">{t('counts.sheet.title')}</div>
        <div className="print-date" dir="ltr">
          {meta.date}
        </div>
      </div>

      <div className="sheet-meta">
        <span>
          {t('counts.sheet.chamber')}: <strong>{meta.chamberNameAr}</strong>
          <span className="u-user" dir="ltr">
            {' '}
            {meta.chamberCode}
          </span>
        </span>
        <span>
          {t('counts.sheet.count')}: {meta.countLabel}
        </span>
        <span>
          {t('counts.sheet.date')}: <span dir="ltr">{meta.date}</span>
        </span>
        <span>
          {t('counts.sheet.lines')}: {lines.length}
        </span>
      </div>

      <table className="sheet-table">
        <thead>
          <tr>
            <th className="sheet-no">{t('counts.sheet.lineNo')}</th>
            <th className="sheet-code">{t('counts.sheet.itemCode')}</th>
            <th>{t('counts.sheet.item')}</th>
            <th className="sheet-date">{t('counts.sheet.production')}</th>
            <th className="sheet-date">{t('counts.sheet.expiry')}</th>
            <th className="sheet-write">{t('counts.sheet.qty')}</th>
            <th className="sheet-write">{t('counts.sheet.note')}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={line.batchId}>
              <td className="sheet-no">{index + 1}</td>
              <td className="sheet-code" dir="ltr">
                {line.itemCode}
              </td>
              <td>{line.itemNameAr}</td>
              <td className="sheet-date" dir="ltr">
                {formatDate(line.productionDate)}
              </td>
              <td className="sheet-date" dir="ltr">
                {formatDate(line.expiryDate)}
              </td>
              <td className="sheet-write" />
              <td className="sheet-write" />
            </tr>
          ))}
        </tbody>
      </table>

      {/* A phone cannot show a 210mm table honestly: the columns would be cut
          or squeezed. The same lines stack as cards with the column name beside
          each value, and the paper keeps the table. */}
      <ul className="sheet-cards">
        {lines.map((line, index) => (
          <li key={line.batchId}>
            <div className="sheet-card-head">
              <span className="sheet-card-no">{index + 1}</span>
              <span>{line.itemNameAr}</span>
            </div>
            <div className="sheet-card-row">
              <span>{t('counts.sheet.itemCode')}</span>
              <span dir="ltr">{line.itemCode}</span>
            </div>
            <div className="sheet-card-row">
              <span>{t('counts.sheet.production')}</span>
              <span dir="ltr">{formatDate(line.productionDate)}</span>
            </div>
            <div className="sheet-card-row">
              <span>{t('counts.sheet.expiry')}</span>
              <span dir="ltr">{formatDate(line.expiryDate)}</span>
            </div>
            <div className="sheet-card-row sheet-card-write">
              <span>{t('counts.sheet.qty')}</span>
              <span className="sheet-card-box" aria-hidden="true" />
            </div>
          </li>
        ))}
      </ul>

      <div className="sheet-sign">
        <span>
          {t('counts.sheet.countedBy')}: ......................................
        </span>
        <span>
          {t('counts.sheet.signature')}: ......................................
        </span>
      </div>
      <p className="sheet-foot">{t('counts.sheet.foot')}</p>
    </section>
    </div>
  )
}

/**
 * The sheet on screen, with a print button, so he sees the paper before it is
 * taken. On paper the toolbar and every button drop out and only the sheet is
 * left: the print rules in styles.css hide them.
 */
export function SheetPreview({
  meta,
  lines,
  onBack,
}: {
  meta: SheetMeta
  lines: SheetLine[]
  onBack: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="page page-sheet">
      <div className="sheet-bar no-print">
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          {t('counts.sheet.back')}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          {t('counts.sheet.print')}
        </button>
      </div>
      <CountSheet meta={meta} lines={lines} />
    </div>
  )
}
