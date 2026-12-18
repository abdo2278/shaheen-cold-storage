/**
 * The English words, assembled from the areas beside this file.
 *
 * One file per area of the screen, the same names as the other language, so a
 * label and its translation sit at the same path in both. `parity.test.ts` walks
 * the two trees and fails when a key exists in one and not the other.
 */
import { enShell } from './shell'
import { enPermits } from './permits'
import { enStock } from './stock'
import { enFlow } from './flow'
import { enCounts } from './counts'
import { enReports } from './reports'
import { enAdmin } from './admin'
import { enPeople } from './people'
import { enImport } from './import'
import { enBell } from './bell'
import { enErrors } from './errors'

export const enTranslation = {
  ...enShell,
  ...enPermits,
  ...enStock,
  ...enFlow,
  ...enCounts,
  ...enReports,
  ...enAdmin,
  ...enPeople,
  ...enImport,
  ...enBell,
  ...enErrors,
}
