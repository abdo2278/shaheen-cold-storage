/**
 * One account, being written: the name, the username, the role and the chambers a
 * storekeeper is limited to.
 *
 * The form is unsaved work while it is open, which the shell asks about before it
 * leaves.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Chamber, Role, UserRow } from '../api'
import { Button, ErrorSummary, Field, Select, TextInput } from '../ui'
import { useDraft, clearDraft } from '../use-draft'
import { focusFirstInvalidSoon, isValid } from '../validation'
import { ROLES } from './helpers'

export function UserForm({
  user,
  chambers,
  busy,
  onSubmit,
  onCancel,
}: {
  user: UserRow | null
  chambers: Chamber[]
  busy: boolean
  onSubmit: (input: { fullName: string; username: string; role: Role; warehouseIds: string[] }) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [username, setUsername] = useState(user?.username ?? '')
  const [role, setRole] = useState<Role>(user?.role ?? 'storekeeper')
  const [warehouseIds, setWarehouseIds] = useState<string[]>(user?.warehouses.map((chamber) => chamber.id) ?? [])
  /** The messages appear after the first attempt, not while he is still typing. */
  const [attempted, setAttempted] = useState(false)

  /* A new account is written once and thought about for a while: the draft
     keeps the name and the role across a refresh, and the edit form keeps none
     (the record is the draft). */
  useDraft(
    user === null ? 'users.new' : '',
    { fullName, username, role, warehouseIds },
    (draft) => {
      setFullName(draft.fullName)
      setUsername(draft.username)
      setRole(draft.role)
      setWarehouseIds(draft.warehouseIds)
    },
  )

  const usernameText = username.trim()
  const errors = {
    fullName: fullName.trim() === '' ? t('users.form.errFullName') : null,
    username:
      user !== null || usernameText === '' || usernameText.length >= 3 ? null : t('users.form.errUsername'),
  }
  const valid = isValid(errors)
  const shown = (field: keyof typeof errors) => (attempted ? errors[field] : null)

  return (
    <>
      <div className="panel-head">
        <span className="panel-title">{user ? t('users.form.editTitle') : t('users.form.addTitle')}</span>
      </div>
      <form
        className="panel-body stack-12"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (!valid) {
            setAttempted(true)
            const form = event.currentTarget
            focusFirstInvalidSoon(() => form)
            return
          }
          onSubmit({ fullName: fullName.trim(), username: usernameText.toLowerCase(), role, warehouseIds })
        }}
      >
        {attempted && !valid && (
          <ErrorSummary
            title={t('users.form.errSummary')}
            items={[
              ...(errors.fullName === null
                ? []
                : [{ field: 'user-full-name', label: t('users.form.fullName'), message: errors.fullName }]),
              ...(errors.username === null
                ? []
                : [{ field: 'user-username', label: t('users.form.username'), message: errors.username }]),
            ]}
          />
        )}
        <Field id="user-full-name" label={t('users.form.fullName')} error={shown('fullName')} required>
          {(control) => (
            <TextInput {...control} value={fullName} onChange={(event) => setFullName(event.target.value)} />
          )}
        </Field>
        <Field
          id="user-username"
          label={t('users.form.username')}
          hint={t('users.form.usernameHint')}
          error={shown('username')}
          required
        >
          {(control) => (
            <TextInput
              {...control}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              dir="ltr"
              disabled={user !== null}
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="next"
            />
          )}
        </Field>
        <Field id="user-role" label={t('users.form.role')}>
          {(control) => (
            <Select
              {...control}
              value={role}
              onChange={(event) => setRole(event.target.value as Role)}
              options={ROLES.map((name) => ({ value: name, label: t(`shell.role.${name}`) }))}
            />
          )}
        </Field>

        {role === 'storekeeper' && (
          <div className="field">
            <span>{t('users.form.chambers')}</span>
            <div className="chips-inline chips-wrap">
              {chambers.map((chamber) => {
                const checked = warehouseIds.includes(chamber.id)
                return (
                  <label key={chamber.id} className="chip chip-check">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setWarehouseIds((current) =>
                          checked ? current.filter((id) => id !== chamber.id) : [...current, chamber.id],
                        )
                      }
                    />
                    <span dir="ltr">{chamber.code}</span>
                  </label>
                )
              })}
            </div>
            <span className="inline-note">{t('users.form.chambersHint')}</span>
          </div>
        )}

        <div className="dialog-actions">
          <Button variant="ghost" type="button" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" loading={busy}>
            {user ? t('users.form.save') : t('users.form.create')}
          </Button>
        </div>
      </form>
    </>
  )
}

