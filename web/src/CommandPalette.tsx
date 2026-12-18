/**
 * Ctrl+K: everything the shell can do, from the keyboard.
 *
 * Three groups, in the order a person looks for them: the screens this role may
 * open, the records opened lately, and what the server finds for the same words
 * (أذون, أصناف, دفعات). The first two are answered from memory and draw at once;
 * the third arrives a quarter of a second after typing stops, and a slow answer
 * to "دج" can never land on top of the answer to "دجاج".
 *
 * Matching is `matchesArabic`, so the short vowels, the hamza and the
 * teh-marbuta do not have to be typed the way the office typed them.
 *
 * Enter opens what is highlighted, Esc closes, the arrows move. The keys are
 * read on the input rather than on the window, so typing a letter that happens
 * to be a shortcut can never fire one.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { searchAll, type Me, type SearchHit, type SearchResults } from './api'
import { arabicScore, matchesArabic } from './arabic'
import { MENU, SCREEN_ENTRIES, canOpen, landing } from './app/routes'
import { readRecentRecords } from './recent'
import { Dialog } from './ui'
import type { Tab } from './nav'

const SEARCH_GROUPS = ['permits', 'items', 'batches'] as const

type Item =
  | { kind: 'screen'; key: string; tab: Tab; label: string }
  | { kind: 'record'; key: string; tab: Tab; id: string; label: string }
  | { kind: 'hit'; key: string; hit: SearchHit; label: string }

/** What a search hit is called in one line. */
function hitLabel(hit: SearchHit, t: (key: string, options?: Record<string, unknown>) => string): string {
  if ('permitNo' in hit) return hit.permitNo
  if ('code' in hit) return `${hit.code} · ${hit.nameAr}`
  return `${hit.itemNameAr} · ${hit.expiryDate ?? ''}`
}

export function CommandPalette({
  open,
  onClose,
  session,
  onGo,
  onPickHit,
  onOpenRecord,
}: {
  open: boolean
  onClose: () => void
  session: Me
  onGo: (tab: Tab) => void
  onPickHit: (hit: SearchHit) => void
  onOpenRecord: (tab: Tab, id: string, label: string) => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<SearchResults | null>(null)
  const asked = useRef(0)
  const listId = useId()

  // A fresh palette every time it opens: the last search is not this one.
  useEffect(() => {
    if (!open) return
    setText('')
    setIndex(0)
    setResults(null)
  }, [open])

  useEffect(() => {
    if (!open) return
    const query = text.trim()
    if (query.length < 2) {
      setResults(null)
      return
    }
    const mine = asked.current + 1
    asked.current = mine
    const timer = setTimeout(() => {
      searchAll(query)
        .then((answer) => {
          if (asked.current !== mine) return
          setResults(answer)
        })
        .catch(() => {
          if (asked.current !== mine) return
          setResults(null)
        })
    }, 220)
    return () => clearTimeout(timer)
  }, [text, open])

  const items = useMemo<Item[]>(() => {
    const rows: Item[] = []
    // The thirteen places in the menu, not the twenty screens behind them: a
    // person looks for المخزون, and the strip inside it says which tab.
    const reachable = new Set<Tab>(
      SCREEN_ENTRIES.filter((entry) => canOpen(session, entry.id)).map((entry) => entry.id),
    )
    const screens = MENU.map((entry) => {
      const target = landing(entry, reachable)
      const label = t(entry.labelKey)
      return target === null ? null : { entry, target, label, score: arabicScore(label, text) }
    })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .filter((row) => matchesArabic(row.label, text))
      .sort((a, b) => b.score - a.score)
    for (const row of screens) {
      rows.push({ kind: 'screen', key: `screen-${row.entry.id}`, tab: row.target, label: row.label })
    }
    const records = readRecentRecords().filter(
      (record) => (canOpen(session, record.tab) || record.tab === 'item') && matchesArabic(record.label, text),
    )
    for (const record of records) {
      rows.push({
        kind: 'record',
        key: `record-${record.tab}-${record.id}`,
        tab: record.tab,
        id: record.id,
        label: record.label,
      })
    }
    if (results !== null) {
      for (const group of SEARCH_GROUPS) {
        for (const hit of results[group]) {
          rows.push({ kind: 'hit', key: `hit-${group}-${hit.id}`, hit, label: hitLabel(hit, t) })
        }
      }
    }
    return rows
  }, [session, text, results, t])

  // A shorter list means the old highlight may point past its end.
  useEffect(() => {
    setIndex((was) => (was >= items.length ? 0 : was))
  }, [items.length])

  const pick = useCallback(
    (item: Item | undefined) => {
      if (item === undefined) return
      onClose()
      if (item.kind === 'screen') onGo(item.tab)
      else if (item.kind === 'record') onOpenRecord(item.tab, item.id, item.label)
      else onPickHit(item.hit)
    },
    [onClose, onGo, onOpenRecord, onPickHit],
  )

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setIndex((was) => (items.length === 0 ? 0 : (was + 1) % items.length))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setIndex((was) => (items.length === 0 ? 0 : (was - 1 + items.length) % items.length))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      pick(items[index])
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    }
  }

  const group = (title: string, from: number, count: number) => {
    if (count === 0) return null
    return (
      <div role="group" aria-label={title} key={title}>
        <div className="palette-group">{title}</div>
        {items.slice(from, from + count).map((item, offset) => {
          const at = from + offset
          return (
            <div
              key={item.key}
              id={`${listId}-${at}`}
              role="option"
              aria-selected={at === index}
              className={at === index ? 'palette-row palette-row-on' : 'palette-row'}
              onMouseEnter={() => setIndex(at)}
              onClick={() => pick(item)}
            >
              <span className="palette-label">{item.label}</span>
              <span className="palette-kind">
                {item.kind === 'screen' ? t('palette.screen') : item.kind === 'record' ? t('palette.record') : t('palette.result')}
              </span>
            </div>
          )
        })}
      </div>
    )
  }

  const screenCount = items.filter((item) => item.kind === 'screen').length
  const recordCount = items.filter((item) => item.kind === 'record').length
  const hitCount = items.length - screenCount - recordCount

  return (
    <Dialog open={open} title={t('palette.title')} onClose={onClose}>
      <div className="palette">
        <input
          type="text"
          className="palette-input"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={items.length === 0 ? undefined : `${listId}-${index}`}
          aria-label={t('palette.placeholder')}
          placeholder={t('palette.placeholder')}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setIndex(0)
          }}
          onKeyDown={onKeyDown}
          autoFocus
        />
        <div className="palette-list" id={listId} role="listbox" aria-label={t('palette.title')}>
          {items.length === 0 && <div className="palette-empty">{t('palette.empty')}</div>}
          {group(t('palette.screens'), 0, screenCount)}
          {group(t('palette.records'), screenCount, recordCount)}
          {group(t('palette.results'), screenCount + recordCount, hitCount)}
        </div>
        <div className="palette-foot">{t('palette.foot')}</div>
      </div>
    </Dialog>
  )
}
