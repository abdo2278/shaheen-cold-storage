/**
 * Request shapes for settings (plan section 7.21 and 7.13).
 */
import { z } from 'zod'

export const patchSettingBodySchema = z
  .object({
    key: z.string().trim().min(1).max(80),
    // The value's type depends on the setting, so it is validated against the
    // catalogue rather than here.
    value: z.union([z.number(), z.boolean(), z.string()]),
  })
  .strict()

/**
 * The five approval rules the admin edits as one form (plan section 7.13). The
 * shape is the one GET/PUT /settings/approval-rules documents.
 */
export const approvalRulesBodySchema = z
  .object({
    cartonThreshold: z.number().int().min(0).max(10000),
    requireOverrideApproval: z.boolean(),
    requireAdjustmentApproval: z.boolean(),
    countVarianceTolerance: z.number().int().min(0).max(1000),
    requireScanForOutflow: z.boolean(),
  })
  .strict()

export type ApprovalRulesBody = z.infer<typeof approvalRulesBodySchema>

/**
 * The reset's one field: the password of the account pressing it. The server
 * checks it against that account's own row; the browser is never the judge.
 */
export const resetBodySchema = z.object({
  password: z.string().min(1, 'Enter your password'),
})
