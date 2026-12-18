/**
 * The search box in the top bar, on every screen.
 *
 * It asks the server, not the page: the answer is three short groups (أذون,
 * أصناف, دفعات) that the server has already narrowed to the chambers this person
 * may see, so a storekeeper's search cannot name another chamber's stock. Typing
 * is debounced by a quarter of a second so a word typed quickly is one request
 * rather than eight, and every request carries the text it was for, so a slow
 * answer to "دج" can never land on top of the answer to "دجاج".
 *
 * Enter opens the first row of the first group that has one, Esc closes.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { searchAll, type SearchHit, type SearchResults } from './api'
import { formatDate, formatQty } from './ui'
import { errorTextFor } from './error-messages'

const GROUPS = ['permits', 'items', 'batches'] as const

export function Search({ onPick }: { onPick: (hit: SearchHit) => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [results, setResults] = useState<SearchResults | null>(null)
  const [open, setOpen] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const box = useRef<HTMLDivElement | null>(null)
  const asked = useRef(0)

  useEffect(() => {
    const query = text.trim()
    if (query === '') {
      setResults(null)
      setProblem(null)
      return
    }
    const mine = asked.current + 1
    asked.current = mine
    const timer = setTimeout(() => {
      searchAll(query)
        .then((answer) => {
          // A later keystroke has already asked its own question: drop this one.
          if (asked.current !== mine) return
          setResults(answer)
          setProblem(null)
          setOpen(true)
        })
        .catch((failure: unknown) => {
          if (asked.current !== mine) return
          setResults(null)
          setProblem(errorTextFor(failure))
        })
    }, 220)
    return () => clearTimeout(timer)
  }, [text])

  useEffect(() => {
    function away(event: MouseEvent) {
      if (box.current !== null && !box.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])

  const rows: Array<{ group: (typeof GROUPS)[number]; hit: SearchHit }> = []
  if (results !== null) {
    for (const group of GROUPS) {
      for (const hit of results[group]) rows.push({ group, hit })
    }
  }

  function pick(hit: SearchHit) {
    setOpen(false)
    setText('')
    setResults(null)
    onPick(hit)
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false)
      event.currentTarget.blur()
      return
    }
    if (event.key === 'Enter' && rows.length > 0) {
      event.preventDefault()
      pick(rows[0]!.hit)
    }
  }

  const nothing = open && results !== null && rows.length === 0

  return (
    <div className="search" ref={box}>
      <input
        type="search"
        className="search-input"
        value={text}
        placeholder={t('search.placeholder')}
        aria-label={t('search.placeholder')}
        onChange={(event) => setText(event.target.value)}
        onFocus={() => {
          if (results !== null) setOpen(true)
        }}
        onKeyDown={onKeyDown}
      />
      {open && (rows.length > 0 || nothing || problem !== null) && (
        <div className="search-panel" role="listbox" aria-label={t('search.results')}>
          {problem !== null && <div className="search-empty">{problem}</div>}
          {nothing && <div className="search-empty">{t('search.nothing')}</div>}
          {GROUPS.map((group) => {
            const hits = results?.[group] ?? []
            if (hits.length === 0) return null
            return (
              <div key={group} className="search-group">
                <div className="search-group-title">{t(`search.group.${group}`)}</div>
                {hits.map((hit) => (
                  <button
                    key={`${group}-${hit.id}`}
                    type="button"
                    className="search-row"
                    onClick={() => pick(hit)}
                  >
                    {group === 'permits' && 'permitNo' in hit && (
                      <>
                        <span className="search-main">
                          <span dir="ltr">{hit.permitNo}</span>
                        </span>
                        <span className="search-meta">
                          {hit.permitDate === null ? '' : formatDate(hit.permitDate)}
                          {hit.direction === null ? '' : ` · ${t(`search.direction.${hit.direction}`)}`}
                          {hit.destinationName === null ? '' : ` · ${hit.destinationName}`}
                          {` · ${t('search.lines', { count: hit.lineCount })}`}
                        </span>
                      </>
                    )}
                    {group === 'items' && 'code' in hit && (
                      <>
                        <span className="search-main">
                          {hit.nameAr}
                          <span className="search-code" dir="ltr">
                            {hit.code}
                          </span>
                        </span>
                        <span className="search-meta">
                          {hit.categoryName}
                          {hit.nameEn === null ? '' : ` · ${hit.nameEn}`}
                        </span>
                      </>
                    )}
                    {group === 'batches' && 'chamberCode' in hit && (
                      <>
                        <span className="search-main">
                          {hit.itemNameAr}
                          <span className="search-code" dir="ltr">
                            {hit.itemCode}
                          </span>
                        </span>
                        <span className="search-meta">
                          <span className="search-chunk">
                            {t('search.chamber')}{' '}
                            <span dir="ltr">{hit.chamberCode}</span>
                          </span>
                          <span className="search-chunk">
                            {t('search.made')}{' '}
                            <span dir="ltr">{formatDate(hit.productionDate)}</span>
                          </span>
                          <span className="search-chunk">
                            {t('search.expires')}{' '}
                            <span dir="ltr">{formatDate(hit.expiryDate)}</span>
                          </span>
                          <span className="search-chunk">
                            {t('search.left')}{' '}
                            <span dir="ltr">{formatQty(hit.qtyOnHand)}</span>
                          </span>
                        </span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
