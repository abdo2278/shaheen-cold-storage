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
 *
 * The paper wears the same furniture as the documents the server prints (navy
 * band, gold rule, navy table header, footer band with the page number): the
 * sheet leaves the same office as the reports, and it should look like it.
 */
import { useTranslation } from 'react-i18next'
import { ScrollBox, formatDate } from './ui'
import { Button } from './ui'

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

/** The install icon's own geometry, so the paper carries the app's mark. */
function BrandMark() {
  return (
    <svg className="print-mark" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <rect className="print-mark-base" x="4" y="4" width="504" height="504" rx="96" strokeWidth="26" />
      <rect className="print-mark-accent" x="132" y="248" width="56" height="136" />
      <rect className="print-mark-accent" x="228" y="248" width="56" height="136" />
      <rect className="print-mark-accent" x="324" y="248" width="56" height="136" />
      <rect className="print-mark-accent" x="132" y="168" width="248" height="40" />
    </svg>
  )
}

export function CountSheet({ meta, lines }: { meta: SheetMeta; lines: SheetLine[] }) {
  const { t } = useTranslation()
  return (
    <div className="sheet-scroll">
    <section className="count-sheet">
      <div className="print-head">
        <div className="print-brand">
          <BrandMark />
          <div>
            <div className="print-name">{t('app.name')}</div>
            <div className="print-from">{t('counts.sheet.printedFrom')}</div>
          </div>
        </div>
        <div className="print-title">{t('counts.sheet.title')}</div>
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
          {t('counts.sheet.count')}: <bdi>{meta.countLabel}</bdi>
        </span>
        <span>
          {t('counts.sheet.date')}: <span dir="ltr">{meta.date}</span>
        </span>
        <span>
          {t('counts.sheet.lines')}: {lines.length}
        </span>
      </div>

      <ScrollBox>
      <table className="sheet-table">
        <thead>
          {/* Which sheet this page belongs to, repeated on every page: a page
              that comes loose on the floor still says its chamber and its day.
              The strip above says the same thing on page one, so on paper this
              row takes its place and the strip drops out. */}
          <tr className="sheet-repeat">
            <th colSpan={7}>
              <span>
                {t('counts.sheet.chamber')}: <strong>{meta.chamberNameAr}</strong>{' '}
                <span dir="ltr">{meta.chamberCode}</span>
              </span>
              <span>
                {t('counts.sheet.count')}: <bdi>{meta.countLabel}</bdi>
              </span>
              <span>
                {t('counts.sheet.date')}: <span dir="ltr">{meta.date}</span>
              </span>
              <span>
                {t('counts.sheet.lines')}: {lines.length}
              </span>
            </th>
          </tr>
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
      </ScrollBox>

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
        <span>{t('counts.sheet.countedBy')}</span>
        <span>{t('counts.sheet.signature')}</span>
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
  onPrint,
}: {
  meta: SheetMeta
  lines: SheetLine[]
  onBack: () => void
  /**
   * The server's own A4 sheet for this chamber. Without it the button falls back
   * to the browser's printer, which prints the screen: the sheet leaves the same
   * office as the reports, so it prints from the same template (owner, 2026-12-14).
   */
  onPrint?: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="page page-sheet">
      <div className="sheet-bar no-print">
        <Button variant="ghost" type="button" onClick={onBack}>
          {t('counts.sheet.back')}
        </Button>
        <Button variant="primary" type="button" onClick={() => (onPrint === undefined ? window.print() : onPrint())}>
          {t('counts.sheet.print')}
        </Button>
      </div>
      <CountSheet meta={meta} lines={lines} />
    </div>
  )
}
