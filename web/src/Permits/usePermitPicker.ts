/**
 * What the line form may offer: which items, which chambers for the chosen item,
 * and how much is left in the picked one.
 *
 * The picker asks the server for batches that hold stock, so a batch whose
 * balance is below zero is not offered here. That is a gap, not a rule: the
 * shortage is shown on the chamber list, the stock screen, the chamber's own
 * contents, the phone's cache and the bell, but this list still starts from
 * "has stock".
 */
import type { BatchView, PermitDirection, PermitLine } from '../api'

export function usePermitPicker({
  lines,
  batches,
  catalogue,
  itemChambers,
  inbound,
  itemId,
  batchId,
  lineDirection,
}: {
  /** The lines already on the open permit, so a draft's own lines are not offered twice. */
  lines: PermitLine[] | undefined
  /** The batch list, as the server sent it. */
  batches: BatchView[]
  /** Every item, for an inbound line; empty for an outbound one. */
  catalogue: Array<{ id: string; code: string; nameAr: string }>
  /** The chambers that hold the chosen item, for an inbound line. */
  itemChambers: BatchView[]
  inbound: boolean
  itemId: string
  batchId: string
  lineDirection: PermitDirection
}) {
  const stockBatches = batches.filter((batch) => batch.availableQty > 0)
  /* One row per item that actually holds stock, because the question he asks is
     about an item: where does it sit, and how much is in each place. */
  const stockItems = stockBatches.reduce<Array<{ id: string; code: string; name: string }>>((options, batch) => {
    if (batch.itemId !== '' && !options.some((option) => option.id === batch.itemId)) {
      options.push({ id: batch.itemId, code: batch.itemCode, name: batch.itemName })
    }
    return options
  }, [])
  /* Every item, not only the ones that hold stock: an inbound line is how an
     item that is in no chamber yet gets its first balance. */
  const itemChoices = inbound
    ? catalogue.map((item) => ({ id: item.id, code: item.code, name: item.nameAr }))
    : stockItems
  const itemBatches: BatchView[] = inbound ? itemChambers : stockBatches.filter((batch) => batch.itemId === itemId)
  const pickedBatch = (inbound ? itemBatches : stockBatches).find((batch) => batch.batchId === batchId)
  /* A draft's lines are not stock yet, so the balance does not know about them.
     A second line on the same batch has to see the first one, or the form offers
     the whole balance twice (owner, 2026-12-09: "ازاي هنا بيضيف سطر تاني بعد ما
     سحبت 152"). */
  const committedOnBatch = (id: string) =>
    (lines ?? []).filter((line) => line.batchId === id).reduce((sum, line) => sum + Number(line.qty), 0)
  /** What is left to take from this batch: an inbound line adds, so nothing is taken. */
  const remainingOnBatch = (batch: BatchView) =>
    lineDirection === 'outflow' ? batch.availableQty - committedOnBatch(batch.batchId) : batch.availableQty

  return { stockBatches, itemChoices, itemBatches, pickedBatch, committedOnBatch, remainingOnBatch }
}
