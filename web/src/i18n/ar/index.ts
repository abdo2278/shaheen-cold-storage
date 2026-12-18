/**
 * The Arabic words, assembled from the areas beside this file.
 *
 * One file per area of the screen, the same names as the other language, so a
 * label and its translation sit at the same path in both. `parity.test.ts` walks
 * the two trees and fails when a key exists in one and not the other.
 */
import { arShell } from './shell'
import { arPermits } from './permits'
import { arStock } from './stock'
import { arFlow } from './flow'
import { arCounts } from './counts'
import { arReports } from './reports'
import { arAdmin } from './admin'
import { arPeople } from './people'
import { arImport } from './import'
import { arBell } from './bell'
import { arErrors } from './errors'

export const arTranslation = {
  ...arShell,
  ...arPermits,
  ...arStock,
  ...arFlow,
  ...arCounts,
  ...arReports,
  ...arAdmin,
  ...arPeople,
  ...arImport,
  ...arBell,
  ...arErrors,
}
