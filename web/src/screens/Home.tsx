/**
 * The home screen: each role lands on a starting point that states, in one
 * line, what it is for and what to do next.
 *
 *  - The storekeeper gets the one action that matters inside a cold chamber —
 *    a large "New dispatch" button — then what has not reached the ledger yet,
 *    then his chambers.
 *  - The admin gets what needs attention right now (waiting approvals, stock
 *    below zero, batches about to expire), every row clickable, then the key
 *    numbers.
 *  - The viewer gets the key numbers and the way into the stock list.
 *
 * Everything here is a read the API already answers; nothing is computed in the
 * browser that the server owns.
 */
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ClipboardCheck,
  Layers,
  PackagePlus,
  ScanLine,
  Send,
  Snowflake,
  Truck,
} from 'lucide-react'
import { fetchAging, fetchKpis, fetchNotifications, fetchQueue, type AgingBucket, type Me } from '../api'
import { useQuery } from '../query'
import { KEYS } from '../query-keys'
import { Button, formatQty, cairoDaysAgo, cairoToday } from '../ui'
import type { Tab } from '../nav'

function Greeting({ role, name }: { role: string; name: string }) {
  const { t } = useTranslation()
  return (
    <span className="home-hello">
      {t('home.hello', { name })} · {t(`shell.role.${role}`, { defaultValue: role })}
    </span>
  )
}

/** One key number, drawn large and quiet. */
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <div className="stat-value" dir="ltr">
        {value}
      </div>
      <div className="stat-label">{label}</div>
    </div>
  )
}

/** A row of the "needs attention" list: an icon, a sentence, and the way in. */
function AttentionRow({
  icon,
  text,
  action,
  onClick,
  tone,
}: {
  icon: React.ReactNode
  text: string
  action: string
  onClick: () => void
  tone: 'warn' | 'bad' | 'neutral'
}) {
  return (
    <button type="button" className={`attention-row attention-${tone}`} onClick={onClick}>
      <span className="attention-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="attention-text">{text}</span>
      <span className="attention-action">
        {action}
        <ArrowRight size={18} className="attention-arrow" aria-hidden="true" />
      </span>
    </button>
  )
}

/**
 * The three first steps, by role.
 *
 * A new person opens this app and does not know what it is for yet. The card
 * names the three things that role does first, each one a link to the screen,
 * and each one can be ticked off; when all three are ticked the card is gone for
 * good. The ticks are kept per role in this browser.
 */
const FIRST_STEPS: Record<string, Array<{ tab: Tab }>> = {
  storekeeper: [{ tab: 'dispatch' }, { tab: 'outbox' }, { tab: 'counts' }],
  admin: [{ tab: 'settings' }, { tab: 'items' }, { tab: 'approvals' }],
  viewer: [{ tab: 'viewer' }, { tab: 'movements' }, { tab: 'reports' }],
}

function StartHere({ role, onOpenTab }: { role: string; onOpenTab: (tab: Tab) => void }) {
  const { t } = useTranslation()
  const steps = FIRST_STEPS[role] ?? FIRST_STEPS.viewer!
  const key = `shaheen.startHere.${role}`
  const [done, setDone] = useState<number[]>(() => {
    try {
      const saved = window.localStorage.getItem(key)
      return saved === null ? [] : (JSON.parse(saved) as number[])
    } catch {
      return []
    }
  })
  if (done.length >= steps.length) return null

  function tick(index: number) {
    const next = [...new Set([...done, index])]
    setDone(next)
    try {
      window.localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* No storage: the card comes back next visit, which is harmless. */
    }
  }

  return (
    <section className="start-here" aria-labelledby="start-here-title">
      <h2 className="home-section-title" id="start-here-title">
        {t('home.startHere.title')}
      </h2>
      <ol className="start-here-list">
        {steps.map((step, index) => (
          <li key={step.tab} className={done.includes(index) ? 'start-here-step is-done' : 'start-here-step'}>
            <button type="button" className="start-here-go" onClick={() => onOpenTab(step.tab)}>
              <span className="start-here-no">{index + 1}</span>
              <span>{t(`home.startHere.${role}.${index}`)}</span>
              <ArrowRight size={18} className="attention-arrow" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="start-here-tick"
              aria-pressed={done.includes(index)}
              aria-label={t('home.startHere.done')}
              onClick={() => tick(index)}
            >
              <Check size={18} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function Home({
  session,
  queued,
  online,
  onNewDispatch,
  onOpenOutbox,
  onOpenTab,
  onScan,
}: {
  session: Me
  queued: number
  online: boolean
  onNewDispatch: () => void
  onOpenOutbox: () => void
  onOpenTab: (tab: Tab) => void
  /** Asks the shell to open the scanner: the layer lives in the shell. */
  onScan: () => void
}) {
  const { t } = useTranslation()
  const canApprove = session.capabilities.includes('approval.decide')
  const canRead = session.capabilities.includes('masterdata.read')
  const canDispatch = session.capabilities.includes('submission.create')
  const canReceive = session.capabilities.includes('batch.create')

  const range = useMemo(() => ({ from: cairoDaysAgo(30), to: cairoToday() }), [])
  const loadKpis = useCallback(() => (canRead ? fetchKpis(range.from, range.to) : Promise.resolve(null)), [canRead, range])
  /* The queue and the backlog are the office's reads (approval.decide). Asking
     for them as a storekeeper answered 403, which reads as a broken app; they
     are not asked for. */
  const loadQueue = useCallback(() => (canApprove ? fetchQueue() : Promise.resolve([])), [canApprove])
  const loadNotifications = useCallback(() => fetchNotifications(), [])
  const loadAging = useCallback(() => (canApprove ? fetchAging(24) : Promise.resolve([] as AgingBucket[])), [canApprove])

  const kpis = useQuery(`overview:kpis:${range.from}:${range.to}`, loadKpis)
  const queue = useQuery(KEYS.approvals, loadQueue)
  const notifications = useQuery(KEYS.notifications, loadNotifications)
  const aging = useQuery('overview:aging:24', loadAging)

  const negative = (notifications.data?.items ?? []).filter((item) => item.source === 'negative_balance')
  const expiring = (notifications.data?.items ?? []).filter((item) => item.source === 'expiring')
  const waitingCount = Array.isArray(queue.data) ? queue.data.length : 0
  const oldest = Array.isArray(aging.data) && aging.data.length > 0 ? Math.max(...aging.data.map((b) => b.oldestHours)) : 0

  const role = session.role

  return (
    <div className="page page-home">
      <div className="page-head">
        <div className="page-head-main">
          <h1 className="page-title">{t('home.title')}</h1>
          <p className="page-sub">
            <Greeting role={role} name={session.user.fullName} />
          </p>
        </div>
      </div>

      {/* The storekeeper's starting point: one action, large enough for a glove. */}
      {role === 'storekeeper' || canDispatch ? (
        <section className="home-hero" aria-labelledby="home-work-title">
          <h2 className="home-hero-title" id="home-work-title">
            {t('home.workTitle')}
          </h2>
          <p className="muted">{t('home.workSub')}</p>
          <button type="button" className="tap tap-primary home-cta" onClick={onNewDispatch}>
            <Truck size={28} aria-hidden="true" />
            {t('home.newDispatch')}
          </button>
          {/* The two things the same person does at the same door. */}
          <div className="home-cta-row">
            {canReceive && (
              <button type="button" className="tap tap-secondary" onClick={() => onOpenTab('chambers')}>
                <PackagePlus size={22} aria-hidden="true" />
                {t('home.receiveGoods')}
              </button>
            )}
            <button type="button" className="tap tap-secondary" onClick={onScan}>
              <ScanLine size={22} aria-hidden="true" />
              {t('home.scanPermit')}
            </button>
          </div>
          {queued > 0 ? (
            <button type="button" className="home-unsent" onClick={onOpenOutbox}>
              <Send size={20} aria-hidden="true" />
              <span>
                {online ? t('home.unsentOnline', { count: queued }) : t('home.unsentOffline', { count: queued })}
              </span>
              <span className="attention-action">
                {t('outbox.sendAll')}
                <ArrowRight size={18} className="attention-arrow" aria-hidden="true" />
              </span>
            </button>
          ) : (
            <p className="home-quiet">
              <Check size={20} aria-hidden="true" />
              {t('home.allSent')}
            </p>
          )}
        </section>
      ) : null}

      {/* The way in, for whoever has just been handed this app. */}
      <StartHere role={role} onOpenTab={onOpenTab} />

      {/* What the office has to act on now, before any number. */}
      {canApprove && (
        <section className="home-attention" aria-labelledby="home-attention-title">
          <h2 className="home-section-title" id="home-attention-title">
            {t('home.attentionTitle')}
          </h2>
          {notifications.loading && queue.loading ? (
            <div className="skeleton" aria-hidden="true" />
          ) : notifications.error !== null || queue.error !== null ? (
            <div className="notice notice-warn">
              {t('home.attentionError')}
              <Button variant="ghost" size="sm" type="button" onClick={() => { void notifications.reload(); void queue.reload() }}>
                {t('common.retry')}
              </Button>
            </div>
          ) : waitingCount === 0 && negative.length === 0 && expiring.length === 0 ? (
            <p className="home-quiet">
              <Check size={20} aria-hidden="true" />
              {t('home.allClear')}
            </p>
          ) : (
            <ul className="attention-list">
              {waitingCount > 0 && (
                <li>
                  <AttentionRow
                    icon={<ClipboardCheck size={22} aria-hidden="true" />}
                    tone="neutral"
                    text={t('home.waiting', { count: waitingCount, hours: oldest })}
                    action={t('nav.approvals')}
                    onClick={() => onOpenTab('queue')}
                  />
                </li>
              )}
              {negative.map((item) => (
                <li key={item.key}>
                  <AttentionRow
                    icon={<AlertTriangle size={22} aria-hidden="true" />}
                    tone="bad"
                    text={t('home.negative', { item: item.itemNameAr, qty: formatQty(item.qty ?? 0) })}
                    action={t('nav.batches')}
                    onClick={() => onOpenTab('batches')}
                  />
                </li>
              ))}
              {expiring.map((item) => (
                <li key={item.key}>
                  <AttentionRow
                    icon={<Layers size={22} aria-hidden="true" />}
                    tone="warn"
                    text={t('home.expiring', { item: item.itemNameAr, days: item.daysRemaining ?? 0 })}
                    action={t('nav.batches')}
                    onClick={() => onOpenTab('batches')}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* The chambers this storekeeper is responsible for. */}
      {role === 'storekeeper' && session.warehouses.length > 0 && (
        <section className="home-chambers" aria-labelledby="home-chambers-title">
          <h2 className="home-section-title" id="home-chambers-title">
            {t('home.chambersTitle')}
          </h2>
          <ul className="home-chamber-list">
            {session.warehouses.map((chamber) => (
              <li key={chamber.id}>
                <button type="button" className="home-chamber" onClick={() => onOpenTab('chambers')}>
                  <Snowflake size={22} aria-hidden="true" />
                  <span className="home-chamber-name">{chamber.nameAr}</span>
                  <span className="home-chamber-code" dir="ltr">
                    {chamber.code}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Key numbers, last: they describe, they do not call for action. */}
      {canRead && (kpis.data !== null || kpis.error !== null) && (
        <section className="home-numbers" aria-labelledby="home-numbers-title">
          <h2 className="home-section-title" id="home-numbers-title">
            {t('home.numbersTitle')}
          </h2>
          {kpis.error !== null ? (
            <div className="notice notice-warn">
              {t('home.numbersError')}
              <Button variant="ghost" size="sm" type="button" onClick={() => kpis.reload()}>
                {t('common.retry')}
              </Button>
            </div>
          ) : kpis.data !== null ? (
            <div className="stats">
              <Stat label={t('home.numberStock')} value={formatQty(notifications.data?.count ?? 0)} />
              <Stat label={t('home.numberTurnover')} value={formatQty(kpis.data.turnover ?? 0)} />
              <Stat label={t('home.numberAvgAge')} value={formatQty(kpis.data.avgAgeDays ?? 0)} />
              <Stat label={t('home.numberDispatch')} value={formatQty(kpis.data.dispatchPerDay ?? 0)} />
              {/* The two figures نظرة عامة used to hold: the stock that has already
                  gone past its date, and the permits still waiting for a decision. */}
              <Stat label={t('home.numberExpired')} value={formatQty(kpis.data.expiredValueCartons ?? 0)} />
              {canApprove && <Stat label={t('home.numberBacklog')} value={formatQty(waitingCount)} />}
            </div>
          ) : null}
        </section>
      )}

      {/* The backlog by chamber: what has been sitting longest, the one thing on
          نظرة عامة that called for a decision rather than a number. */}
      {canApprove && Array.isArray(aging.data) && aging.data.length > 0 && (
        <section className="home-numbers" aria-labelledby="home-aging-title">
          <h2 className="home-section-title" id="home-aging-title">
            {t('home.agingTitle')}
          </h2>
          <p className="muted">{t('home.agingHint')}</p>
          <ul className="list-plain">
            {[...aging.data]
              .sort((left, right) => right.oldestHours - left.oldestHours)
              .slice(0, 5)
              .map((bucket) => (
                <li key={bucket.warehouseId ?? bucket.storekeeper ?? 'all'}>
                  <div className="ci-main">
                    <span>{bucket.warehouseNameAr ?? bucket.warehouseCode ?? bucket.storekeeper ?? '—'}</span>
                    <span className="ci-code">{t('home.agingHours', { hours: bucket.oldestHours })}</span>
                  </div>
                  <div className="ci-sub">
                    {t('home.agingCount', { count: bucket.count })}
                  </div>
                  <div className="home-aging-bar">
                    <span className="home-aging-track" aria-hidden="true">
                      <span
                        className="home-aging-fill"
                        style={{ width: `${Math.max(8, Math.round((bucket.oldestHours / Math.max(oldest, 1)) * 100))}%` }} // ui-allow-inline dynamic aging bar width
                      />
                    </span>
                  </div>
                </li>
              ))}
          </ul>
        </section>
      )}

      {/* The way in, for a role that reads rather than acts. */}
      {!canDispatch && canRead && (
        <section className="home-wayin" aria-label={t('nav.viewer')}>
          <AttentionRow
            icon={<Layers size={22} aria-hidden="true" />}
            tone="neutral"
            text={t('home.wayin')}
            action={t('nav.viewer')}
            onClick={() => onOpenTab('viewer')}
          />
        </section>
      )}
    </div>
  )
}
