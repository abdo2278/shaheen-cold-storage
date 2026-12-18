/**
 * The component gallery: every shared component, and every state of it, on one
 * page.
 *
 * It is hidden: it opens only from a mock session (`?mock=1`) with the admin
 * capability, and no navigation entry points at it. Its job is the visual suite
 * (web/qa) and a person checking a change to the library without walking every
 * screen. It changes nothing in the app.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  FormSection,
  IconButton,
  NumberInput,
  PageHeader,
  Pill,
  Segmented,
  Select,
  Tabs,
  Textarea,
  TextInput,
  useToast,
} from './ui'

export function Gallery() {
  const { t } = useTranslation()
  const toast = useToast()
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [category, setCategory] = useState('cat-1')
  const [note, setNote] = useState('')
  const [active, setActive] = useState(true)
  const [segment, setSegment] = useState('one')
  const [tab, setTab] = useState('one')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const rows = [
    { id: '1', code: 'CHK-01', name: 'دجاج مجمد', qty: 240 },
    { id: '2', code: 'BEEF-02', name: 'لحم بقري', qty: -7 },
    { id: '3', code: 'FSH-03', name: 'سمك فيليه', qty: 18 },
  ]

  return (
    <div className="screen">
      <PageHeader title={t('gallery.title')} sub={t('gallery.sub')}>
        <Button variant="primary">{t('gallery.primary')}</Button>
      </PageHeader>

      <Card title={t('gallery.buttons')}>
        <div className="row">
          <Button variant="primary">{t('gallery.primary')}</Button>
          <Button variant="secondary">{t('gallery.secondary')}</Button>
          <Button variant="danger">{t('gallery.danger')}</Button>
          <Button variant="ghost">{t('gallery.ghost')}</Button>
        </div>
        <div className="row">
          <Button variant="primary" size="sm">
            {t('gallery.small')}
          </Button>
          <Button variant="primary" loading>
            {t('gallery.loading')}
          </Button>
          <Button variant="secondary" leadingIcon={<span aria-hidden="true">+</span>}>
            {t('gallery.withIcon')}
          </Button>
          <IconButton label={t('gallery.iconButton')}>
            <span aria-hidden="true">×</span>
          </IconButton>
        </div>
      </Card>

      <Card title={t('gallery.fields')}>
        <FormSection title={t('gallery.section')} hint={t('gallery.sectionHint')}>
          <Field id="gallery-name" label={t('gallery.name')} hint={t('gallery.nameHint')} required>
            {(control) => (
              <TextInput {...control} value={name} onChange={(event) => setName(event.target.value)} />
            )}
          </Field>
          <Field id="gallery-name-bad" label={t('gallery.name')} error={t('gallery.nameError')}>
            {(control) => <TextInput {...control} value="" onChange={() => undefined} />}
          </Field>
          <Field id="gallery-qty" label={t('gallery.quantity')} hint={t('gallery.quantityHint')}>
            {(control) => <NumberInput {...control} value={quantity} onChange={setQuantity} />}
          </Field>
          <Field id="gallery-cat" label={t('gallery.category')}>
            {(control) => (
              <Select
                {...control}
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                options={[
                  { value: 'cat-1', label: t('gallery.cat1') },
                  { value: 'cat-2', label: t('gallery.cat2') },
                ]}
              />
            )}
          </Field>
          <Field id="gallery-note" label={t('gallery.note')}>
            {(control) => <Textarea {...control} value={note} onChange={(event) => setNote(event.target.value)} />}
          </Field>
          <Checkbox
            label={t('gallery.active')}
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
        </FormSection>
        <Segmented
          label={t('gallery.segment')}
          value={segment}
          onChange={setSegment}
          options={[
            { value: 'one', label: t('gallery.one') },
            { value: 'two', label: t('gallery.two') },
          ]}
        />
        <Tabs
          label={t('gallery.tabs')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'one', label: t('gallery.one') },
            { value: 'two', label: t('gallery.two') },
          ]}
        />
      </Card>

      <Card title={t('gallery.badges')}>
        <div className="row">
          <Pill tone="ok">{t('gallery.ok')}</Pill>
          <Pill tone="warn">{t('gallery.warn')}</Pill>
          <Pill tone="bad">{t('gallery.bad')}</Pill>
          <Badge>{t('gallery.neutral')}</Badge>
        </div>
      </Card>

      <Card
        title={t('gallery.table')}
        actions={<Button variant="ghost">{t('gallery.ghost')}</Button>}
      >
        <DataTable
          caption={t('gallery.table')}
          rows={rows}
          rowKey={(row) => row.id}
          rowActions={() => <Button variant="ghost" size="sm">{t('gallery.ghost')}</Button>}
          columns={[
            { key: 'code', label: t('gallery.code'), priority: 'secondary', render: (row) => <span dir="ltr">{row.code}</span> },
            { key: 'name', label: t('gallery.nameCol'), priority: 'primary', render: (row) => row.name },
            { key: 'qty', label: t('gallery.qtyCol'), priority: 'secondary', numeric: true, render: (row) => row.qty },
            { key: 'state', label: t('gallery.badges'), priority: 'extra', render: (row) => <Pill tone={row.qty < 0 ? 'bad' : 'ok'}>{row.qty < 0 ? t('gallery.bad') : t('gallery.ok')}</Pill> },
          ]}
        />
      </Card>

      <Card title={t('gallery.states')}>
        <EmptyState title={t('gallery.empty')} body={t('gallery.emptyBody')} />
        <ErrorState title={t('gallery.error')} body={t('gallery.errorBody')} onRetry={() => undefined} />
      </Card>

      <Card title={t('gallery.dialogs')}>
        <div className="row">
          <Button variant="primary" onClick={() => setDialogOpen(true)}>
            {t('gallery.openDialog')}
          </Button>
          <Button variant="danger" onClick={() => setConfirmOpen(true)}>
            {t('gallery.openConfirm')}
          </Button>
        </div>
      </Card>

      <Card title={t('gallery.toasts')}>
        <div className="row">
          <Button onClick={() => toast.show(t('gallery.toastMessage'))}>{t('gallery.toastOk')}</Button>
          <Button onClick={() => toast.show(t('gallery.toastBadMessage'), { tone: 'bad' })}>
            {t('gallery.toastBad')}
          </Button>
          <Button
            onClick={() =>
              toast.show(t('gallery.toastUndoMessage'), {
                action: { label: t('gallery.undo'), onAction: () => toast.show(t('gallery.undone')) },
              })
            }
          >
            {t('gallery.toastUndo')}
          </Button>
        </div>
      </Card>

      <Dialog
        open={dialogOpen}
        title={t('gallery.dialogTitle')}
        onClose={() => setDialogOpen(false)}
        actions={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" onClick={() => setDialogOpen(false)}>
              {t('common.confirm')}
            </Button>
          </>
        }
      >
        <p className="muted">{t('gallery.dialogBody')}</p>
        <Field id="gallery-dialog-field" label={t('gallery.name')}>
          {(control) => <TextInput {...control} value="" onChange={() => undefined} />}
        </Field>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        danger
        title={t('gallery.confirmTitle')}
        body={t('gallery.confirmBody')}
        confirmLabel={t('gallery.confirm')}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false)
          toast.show(t('gallery.confirmed'))
        }}
      />
    </div>
  )
}
