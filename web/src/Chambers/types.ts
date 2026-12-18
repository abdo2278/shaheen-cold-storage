/**
 * The chambers screen's state, in one bundle: the list and the open chamber, the
 * batch being received, and the two corrections.
 */
import type { useChamberAddItem } from './useChamberAddItem'
import type { useChamberAdjust } from './useChamberAdjust'
import type { useChamberList } from './useChamberList'

export interface ChambersState {
  list: ReturnType<typeof useChamberList>
  addItem: ReturnType<typeof useChamberAddItem>
  adjust: ReturnType<typeof useChamberAdjust>
  canManage: boolean
  canReceive: boolean
  canReverse: boolean
  onEditItem?: (itemId: string) => void
}
