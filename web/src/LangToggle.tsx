/**
 * The language switch. One button that shows the language you would switch TO,
 * written in that language, so it can be found by someone who cannot read the
 * current one. The choice is kept in this browser; the page reloads so every
 * screen, the text direction and the date isolates start clean.
 */
import { useTranslation } from 'react-i18next'

export const LANG_KEY = 'shaheen.lang'

export function LangToggle() {
  const { i18n } = useTranslation()
  const arabic = i18n.language === 'ar'
  function switchTo() {
    try {
      window.localStorage.setItem(LANG_KEY, arabic ? 'en' : 'ar')
    } catch {
      /* storage can be blocked: the URL still carries the choice below */
    }
    const url = new URL(window.location.href)
    url.searchParams.set('lang', arabic ? 'en' : 'ar')
    window.location.assign(url.toString())
  }
  return (
    <button type="button" className="btn btn-ghost btn-sm lang-toggle" onClick={switchTo} lang={arabic ? 'en' : 'ar'}>
      {/* The word on a desk, the two letters on a phone: at 390 the full name
          took the room the chamber chip needed, and the chip is the one that
          says which chambers this storekeeper is looking at. */}
      <span className="lang-toggle-full">{arabic ? 'English' : 'عربي'}</span>
      <span className="lang-toggle-short" aria-hidden="true">
        {arabic ? 'EN' : 'ع'}
      </span>
    </button>
  )
}
