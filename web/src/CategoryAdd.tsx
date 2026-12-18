/**
 * A small inline "add a category" row for the item forms. A fresh install has no
 * categories and an item cannot be made without one, so the form has to be able
 * to make the first one itself.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createCategory } from './api'
import { Button } from './ui'
import { errorTextFor } from './error-messages'

export function CategoryAdd({ onCreated }: { onCreated: (nameAr: string) => void | Promise<void> }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function add() {
    const trimmed = name.trim()
    if (trimmed === '' || busy) return
    setBusy(true)
    setProblem(null)
    try {
      await createCategory(trimmed)
      setName('')
      await onCreated(trimmed)
    } catch (failure) {
      setProblem(errorTextFor(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="category-add">
      <label className="field">
        <span>{t('categoryAdd.label')}</span>
        <div className="category-add-row">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void add()
              }
            }}
            placeholder={t('categoryAdd.placeholder')}
          />
          <Button variant="ghost" type="button" disabled={busy || name.trim() === ''} onClick={() => void add()}>
            {t('categoryAdd.action')}
          </Button>
        </div>
      </label>
      {problem !== null && <p className="form-error">{problem}</p>}
    </div>
  )
}
