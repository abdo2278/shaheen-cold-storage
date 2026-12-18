/**
 * The language switch. One button that shows the language you would switch TO,
 * written in that language, so it can be found by someone who cannot read the
 * current one. The choice is kept in this browser and applied in place: the page
 * does not reload, so the session and whatever is half typed stay where they are.
 */
import { useTranslation } from 'react-i18next'
import { LANG_KEY, switchLanguage } from './lang'

export { LANG_KEY }

export function LangToggle() {
  const { i18n } = useTranslation()
  const arabic = i18n.language === 'ar'
  function switchTo() {
    void switchLanguage(i18n)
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
