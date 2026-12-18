/**
 * A permit being written: the number, the date, the direction, the destination
 * and the receiver.
 *
 * Only the header. The lines are added to the permit once it exists, on the
 * drawer that replaces this form, so a header mistake is corrected in one place
 * before any stock is named.
 */
import { useTranslation } from 'react-i18next'
import type { DestinationRecord, PermitDirection } from '../api'
import { Button, DateField, ErrorSummary, Field, Select, TextInput } from '../ui'
import { DIRECTIONS } from './helpers'
import type { PermitCreate } from './usePermitCreate'

export function PermitCreatePanel({
  create,
  destinations,
}: {
  create: PermitCreate
  destinations: DestinationRecord[]
}) {
  const { t } = useTranslation()
  const {
    newNo,
    setNewNo,
    newDate,
    setNewDate,
    newDirection,
    setNewDirection,
    newReceiver,
    setNewReceiver,
    newDestinationId,
    setNewDestinationId,
    attemptedCreate,
    createFields,
    createErrors,
    submitCreate,
    busy,
    problem,
    setCreating,
  } = create

  return (
    <div className="panel-body">
      <h3 className="panel-title">{t('permits.createTitle')}</h3>
      {createErrors !== null && <ErrorSummary title={t('permits.errSummary')} items={createErrors} />}
      <Field
        id="permit-no"
        label={t('permits.col.number')}
        error={attemptedCreate ? (createFields[0]?.message ?? null) : null}
        required
      >
        {(control) => (
          <TextInput
            {...control}
            dir="ltr"
            value={newNo}
            onChange={(event) => setNewNo(event.target.value)}
            placeholder="1043"
            inputMode="numeric"
            enterKeyHint="next"
          />
        )}
      </Field>
      <Field
        id="permit-date"
        label={t('permits.form.date')}
        error={attemptedCreate ? (createFields[1]?.message ?? null) : null}
        required
      >
        {(control) => (
          <span id={control.id}>
            <DateField value={newDate} onChange={setNewDate} />
          </span>
        )}
      </Field>
      <Field id="permit-direction" label={t('permits.col.direction')}>
        {(control) => (
          <Select
            {...control}
            value={newDirection}
            onChange={(event) => setNewDirection(event.target.value as PermitDirection)}
            options={DIRECTIONS.map((value) => ({
              value,
              label: t(`permits.direction.${value}`),
            }))}
          />
        )}
      </Field>
      <Field id="permit-destination" label={t('permits.form.destination')}>
        {(control) => (
          <Select
            {...control}
            value={newDestinationId}
            onChange={(event) => setNewDestinationId(event.target.value)}
            options={[
              { value: '', label: t('permits.form.destinationNone') },
              ...destinations.map((destination) => ({
                value: destination.id,
                label: destination.nameAr,
              })),
            ]}
          />
        )}
      </Field>
      <Field id="permit-receiver" label={t('permits.form.receiver')}>
        {(control) => (
          <TextInput
            {...control}
            value={newReceiver}
            onChange={(event) => setNewReceiver(event.target.value)}
            enterKeyHint="done"
          />
        )}
      </Field>
      {problem !== null && <p className="form-error">{problem}</p>}
      <div className="row-actions">
        <Button variant="primary" type="button" loading={busy} onClick={() => void submitCreate()}>
          {t('permits.form.create')}
        </Button>
        <Button variant="ghost" type="button" onClick={() => setCreating(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  )
}
