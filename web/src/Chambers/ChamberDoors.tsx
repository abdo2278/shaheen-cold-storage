/**
 * العنابر as a wall of doors, not a table.
 *
 * A chamber is a room with a number on the door: the number is the biggest thing
 * on the card, the code is small beside it, and what is inside is a figure, a bar
 * built from the expiry bands, one plain sentence, and a taste of the items in it.
 * A storekeeper standing in the cold reads the number first and the figure second;
 * an admin scans the row of doors for the one that is full of stock going off.
 *
 * The bar is the server's bands, not a client guess (web/src/bands.ts): green is
 * fresh, amber is close, red is expired. The sentence under it is the same fact in
 * words, because a bar alone does not say whether it matters.
 */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchChamberContents, type ChamberContents } from '../api'
import { useQuery } from '../query'
import { Pill, Qty, formatDate } from '../ui'
import { worstBand } from '../bands'
import type { ChamberItem } from '../api'
import { cartons, type Row } from './helpers'

/** The chamber's own number, from its name ("عنبر ٣") or its code ("CH-3"). */
function doorNumber(row: Row): string {
  const fromName = /[٠-٩0-9]+/.exec(row.nameAr)?.[0]
  if (fromName !== undefined) return fromName
  const fromCode = /[0-9]+/.exec(row.code)?.[0]
  return fromCode ?? row.code
}

interface BandShare {
  fresh: number
  close: number
  expired: number
  total: number
}

function sharesOf(bands: Record<string, string | number> | undefined): BandShare {
  const value = (key: string) => Number(bands?.[key] ?? 0)
  const fresh = value('ok') + value('green')
  const close = value('yellow') + value('orange')
  const expired = value('red') + value('expired')
  return { fresh, close, expired, total: fresh + close + expired }
}

/**
 * The bar, in the three colours a person reads without a legend.
 *
 * Twenty segments rather than one gradient: a proportion is easier to judge
 * against a fixed number of blocks, and the segments are styled by class, so
 * nothing here needs a computed inline width.
 */
const SEGMENTS = 20

export function BandBar({ bands }: { bands: Record<string, string | number> | undefined }) {
  const share = sharesOf(bands)
  if (share.total <= 0) return null
  const at = (index: number) => ((index + 0.5) / SEGMENTS) * share.total
  return (
    <span className="band-bar" aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, index) => {
        const point = at(index)
        const tone = point < share.fresh ? 'fresh' : point < share.fresh + share.close ? 'close' : 'expired'
        return <span key={index} className={`band-seg band-seg-${tone}`} />
      })}
    </span>
  )
}

/**
 * The bar's own caption, per band.
 *
 * A raw key on a card is an unfinished screen: every band has a sentence in both
 * languages (chambers.band.*), and a row with no band gets no caption at all
 * rather than the key it would have looked up.
 */
function bandCaption(t: (key: string, options?: Record<string, unknown>) => string, band: string | null): string {
  if (band === null) return ''
  // The catalogue already names every band for the chips; the door reads the same
  // sentences, so a band can never say one thing on a card and another in a row.
  return t(`bandValue.${band}`, { defaultValue: '' })
}

/** The same fact as the bar, in the words a storekeeper would use. */
function sentenceFor(t: (key: string, options?: Record<string, unknown>) => string, bands: Record<string, string | number> | undefined): string {
  const share = sharesOf(bands)
  if (share.total <= 0) return t('chambers.door.noStock')
  if (share.expired > 0) return t('chambers.door.someExpired')
  if (share.close > 0) return t('chambers.door.someClose')
  return t('chambers.door.allFresh')
}

/** One door. */
export function ChamberDoor({
  row,
  mine,
  preview,
  onOpen,
}: {
  row: Row
  /** The signed-in storekeeper's own chamber: a ring and a badge. */
  mine: boolean
  /** Two or three items inside, read lazily; empty until they arrive. */
  preview: ChamberItem[]
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const totals = row.totals
  const empty = Number(totals?.cartons ?? 0) === 0
  const stopped = !row.isActive
  const className = [
    'door',
    empty ? 'is-empty' : '',
    stopped ? 'is-stopped' : '',
    mine ? 'is-mine' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button type="button" className={className} onClick={onOpen} aria-label={`${row.nameAr} · ${row.code}`}>
      <span className="door-top">
        <span className="door-no">{doorNumber(row)}</span>
        <span className="door-code" dir="ltr">
          {row.code}
        </span>
        {mine && <Pill tone="ok">{t('chambers.door.yours')}</Pill>}
        {stopped && <Pill tone="bad">{t('chambers.stopped')}</Pill>}
      </span>

      {empty ? (
        <span className="door-empty">
          <span className="door-empty-title">{t('chambers.door.empty')}</span>
          <span className="door-empty-sub">{t('chambers.door.ready')}</span>
        </span>
      ) : (
        <>
          <span className="door-cartons">
            <Qty value={totals?.cartons ?? 0} />
            <span className="door-cartons-unit">{t('chambers.door.cartons')}</span>
          </span>
          <span className="door-items">{t('chambers.door.items', { count: totals?.items ?? 0 })}</span>
          <BandBar bands={totals?.bands} />
          <span className="door-note">
            {bandCaption(t, worstBand(totals?.bands))}
            {bandCaption(t, worstBand(totals?.bands)) === '' ? '' : ' · '}
            {sentenceFor(t, totals?.bands)}
          </span>
        </>
      )}

      {preview.length > 0 && (
        <span className="door-preview">
          {preview.slice(0, 3).map((item) => (
            <span key={item.itemId} className="door-preview-row">
              {/* The name gets the whole width of its line, because at 360 a name
                  sharing a line with a figure came out as one letter and a dot. */}
              <span className="door-preview-name">{item.itemNameAr}</span>
              <span className="door-preview-facts">
                <span className="door-preview-qty num">
                  <Qty value={item.cartons} />
                </span>
                {item.nearestExpiry !== null && (
                  <span className="door-preview-date" dir="ltr">
                    {formatDate(item.nearestExpiry)}
                  </span>
                )}
              </span>
            </span>
          ))}
        </span>
      )}

    </button>
  )
}

/**
 * One door with its preview.
 *
 * The preview is a read of that chamber's contents, cached under the same key the
 * detail pane uses, so opening the door afterwards costs nothing. It is one
 * component per door because a hook cannot live in a map.
 */
export function DoorCard({ row, mine, onOpen }: { row: Row; mine: boolean; onOpen: () => void }) {
  const contents = useQuery<ChamberContents>(
    `chamber:contents:${row.id}`,
    useCallback(() => fetchChamberContents(row.id), [row.id]),
  )
  return <ChamberDoor row={row} mine={mine} preview={contents.data?.items ?? []} onOpen={onOpen} />
}

/** The strip above the wall: how much there is, how many rooms hold it, what needs eyes. */
export function ChamberStats({ rows }: { rows: Row[] }) {
  const { t } = useTranslation()
  const total = rows.reduce((sum, row) => sum + Number(row.totals?.cartons ?? 0), 0)
  const holding = rows.filter((row) => Number(row.totals?.cartons ?? 0) > 0).length
  const alerts = rows.filter((row) => {
    const band = worstBand(row.totals?.bands)
    return band === 'red' || band === 'expired' || band === 'orange'
  }).length
  return (
    <div className="door-stats">
      <div className="door-stat">
        <span className="door-stat-value num">{cartons(total)}</span>
        <span className="door-stat-label">{t('chambers.stats.cartons')}</span>
      </div>
      <div className="door-stat">
        <span className="door-stat-value num">
          {holding}/{rows.length}
        </span>
        <span className="door-stat-label">{t('chambers.stats.holding')}</span>
      </div>
      <div className={alerts > 0 ? 'door-stat is-alert' : 'door-stat'}>
        <span className="door-stat-value num">{alerts}</span>
        <span className="door-stat-label">{t('chambers.stats.alerts')}</span>
      </div>
    </div>
  )
}
