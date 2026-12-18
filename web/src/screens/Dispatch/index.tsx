/**
 * The dispatch screen: the withdrawal, in the order the storekeeper thinks —
 * the item, the chamber he is walking to, the batch inside it, how many
 * cartons, and the permit and destination on the paper.
 *
 * Cold-room rules that shaped this screen (plan section 4.10, and the note that
 * these are acceptance criteria and not styling suggestions):
 *  - every control is at least 64x64 px, because a glove is not a fingertip;
 *  - the permit number is the only thing typed: quantity is stepped with two big
 *    buttons and the destination is picked from a short list;
 *  - the tap budget is five taps from opening the app to a recorded dispatch
 *    (batch, quantity up, quantity up, permit field, submit);
 *  - contrast is 7:1 or better, because the chamber has glare and a fogged visor.
 *
 * The screen is four steps and one form, and each is its own file: this one holds
 * the state (stock, entry, header, keyboard) and decides which of them is showing.
 */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutboxItem } from '../../outbox'
import { BatchStep, ChamberStep } from './Steps'
import { FormScreen } from './FormScreen'
import { ItemStep, LoadingScreen } from './LoadingScreen'
import type { DispatchRefs, DispatchState } from './types'
import { useDispatchEntry } from './useDispatchEntry'
import { useDispatchKeys } from './useDispatchKeys'
import { useDispatchStock } from './useDispatchStock'
import { useDispatchSubmit } from './useDispatchSubmit'

export function DispatchScreen({
  onSubmit,
  onOpenOutbox,
  cartonThreshold,
  initialItemId = null,
  onInitialConsumed,
}: {
  /**
   * Queues the dispatch and, when there is a network, sends it before answering.
   * The answer is what the queue holds afterwards, so the button can never claim
   * a dispatch that the server refused.
   */
  onSubmit: (payload: Record<string, unknown>) => Promise<{ status: 'sent' | 'queued' | 'failed' | 'conflict'; item: OutboxItem | null }>
  onOpenOutbox: () => void
  cartonThreshold: number
  /** The صنف a barcode resolved to, chosen before the screen opened. */
  initialItemId?: string | null
  onInitialConsumed?: () => void
}) {
  const { i18n } = useTranslation()
  const arabic = i18n.language === 'ar'

  const refs: DispatchRefs = {
    item: useRef<HTMLInputElement | null>(null),
    qty: useRef<HTMLInputElement | null>(null),
    destination: useRef<HTMLSelectElement | null>(null),
    steps: useRef<Array<HTMLButtonElement | null>>([]),
    stepScreen: useRef<HTMLDivElement | null>(null),
  }

  const stock = useDispatchStock({ initialItemId, onInitialConsumed })
  const entry = useDispatchEntry({ stock, refs })
  const submit = useDispatchSubmit({ stock, entry, onSubmit: onSubmit as never })
  const keys = useDispatchKeys({ stock, entry, submit, refs })

  const s: DispatchState = { stock, entry, submit, keys, refs, arabic, cartonThreshold, onOpenOutbox }

  if (stock.load !== 'ready' || stock.records.length === 0) return <LoadingScreen s={s} />
  if (stock.itemId === null && entry.lines.length === 0) return <ItemStep s={s} />
  if (stock.itemId !== null && stock.chamberId === null && stock.batch === null) return <ChamberStep s={s} />
  if (stock.itemId !== null && stock.batch === null) return <BatchStep s={s} />
  return <FormScreen s={s} />
}
