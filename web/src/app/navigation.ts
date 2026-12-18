/**
 * Where the app is, and how it moves.
 *
 * The address bar is the source of truth: every screen is `?tab=`, a screen that
 * shows one record carries its id, and Back and Forward move between them because
 * they are history entries rather than React state. This hook owns that: the
 * route, the three moves (`go`, `openRecord`, `closeRecord`), the scroll position
 * each entry remembers, the sentinel entry under Home that asks before the phone's
 * back gesture leaves the app, and the question an edited form gets first.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { confirmLeave, hasUnsavedChanges } from '../history-guards'
import { listTabFor, parseRoute, routeUrl, sameRoute, withRoute, type Route } from '../route'
import type { Tab } from '../nav'

export interface Navigation {
  route: Route
  go: (tab: Tab) => void
  /**
   * Open one record. False when the move was refused, which is what an edited
   * form does: the screen that asked must then leave its own panel alone.
   */
  openRecord: (tab: Tab, id: string) => boolean
  closeRecord: (tab: Tab) => void
}

interface ScrollPosition {
  y: number
  main: number
}

function readScroll(): ScrollPosition {
  return {
    y: window.scrollY,
    main: document.getElementById('main')?.scrollTop ?? 0,
  }
}

function writeScroll(position: ScrollPosition): void {
  window.scrollTo(0, position.y)
  document.getElementById('main')?.scrollTo({ top: position.main })
}

export function useNavigation(desk: boolean, hasSession: () => boolean): Navigation {
  const { t } = useTranslation()
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.search))
  const routeRef = useRef<Route>(route)
  routeRef.current = route

  /** Remember this entry's scroll position before leaving it. */
  function keepScroll(): void {
    window.history.replaceState({ ...(window.history.state ?? {}), scroll: readScroll() }, '')
  }

  /**
   * Back and Forward. The route comes from the address, the scroll position from
   * the entry itself, and an edited form answers before either happens.
   */
  useEffect(() => {
    function onPop(event: PopStateEvent): void {
      const state = event.state as
        | { app?: boolean; sentinel?: boolean; scroll?: ScrollPosition }
        | null
      // The entry under Home: the gesture would leave the app, so ask first.
      if (state?.sentinel === true) {
        if (hasSession() && !confirmLeave(t('nav.leaveApp'))) {
          window.history.pushState({ app: true }, '')
          return
        }
        window.history.back()
        return
      }
      const next = parseRoute(window.location.search)
      const previous = routeRef.current
      if (!sameRoute(previous, next) && hasUnsavedChanges() && !confirmLeave(t('nav.unsaved'))) {
        window.history.pushState({ app: true }, '', routeUrl(window.location.search, previous))
        return
      }
      setRoute((current) => (sameRoute(current, next) ? current : next))
      // The screen draws its data first; the position is restored after it.
      const scroll = state?.scroll
      if (scroll !== undefined) {
        window.setTimeout(() => writeScroll(scroll), 0)
        window.setTimeout(() => writeScroll(scroll), 150)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [t, hasSession])

  /**
   * One entry of our own under Home, so the phone's back gesture on the first
   * screen cannot drop out of the app without a question.
   */
  useEffect(() => {
    const state = window.history.state as { app?: boolean } | null
    if (state?.app === true) return
    window.history.replaceState({ ...(state ?? {}), app: true, sentinel: true }, '')
    window.history.pushState({ app: true }, '')
  }, [])

  /** Leave for another screen: a new history entry, at the top of the page. */
  function go(next: Tab): void {
    const target = navTargetFor(next, desk)
    const current = routeRef.current
    if (target === current.tab && current.id === null) {
      writeScroll({ y: 0, main: 0 })
      return
    }
    if (hasUnsavedChanges() && !confirmLeave(t('nav.unsaved'))) return
    keepScroll()
    const search = withRoute(window.location.search, { tab: target, id: null })
    window.history.pushState({ app: true, scroll: { y: 0, main: 0 } }, '', `?${search}`)
    setRoute({ tab: target, id: null })
    writeScroll({ y: 0, main: 0 })
  }

  /** Open one record: its id goes into the address as well as the screen. */
  function openRecord(tab: Tab, id: string): boolean {
    const next: Route = { tab, id }
    if (sameRoute(routeRef.current, next)) return true
    // The question belongs here, with the move, and its answer belongs to the
    // caller: a refused move used to leave the screen opening the record anyway.
    if (hasUnsavedChanges() && !confirmLeave(t('nav.unsaved'))) return false
    keepScroll()
    const search = withRoute(window.location.search, next)
    window.history.pushState({ app: true, scroll: { y: 0, main: 0 } }, '', `?${search}`)
    setRoute(next)
    return true
  }

  /** Close a record back to its list, which is an entry of its own. */
  function closeRecord(tab: Tab): void {
    go(listTabFor(tab))
  }

  return { route, go, openRecord, closeRecord }
}

/** Imported here rather than at the top to keep the module's own list short. */
import { navTarget as navTargetFor } from './routes'
