/**
 * Settings rules (plan section 7.21 and appendix A).
 *
 * A setting is read as data, never hard-coded, and every change is audited with
 * its before and after. The catalogue in src/lib/settings-catalogue.ts owns the
 * type and the bounds; this service is the only place that writes the table.
 *
 * Reading settings: they are small (21 rows), they change rarely, and a change
 * must take effect at once. The simplest correct thing is to read them when
 * they are needed rather than to cache them and worry about invalidation. When a
 * hot path needs them (the approval rule, in Phase 2), that path reads them
 * inside its own transaction, which is what plan section 3.5 asks for.
 */
import { withTransaction } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import { errors } from '../../lib/errors.js'
import {
  findSetting,
  SETTINGS_CATALOGUE,
  validateSettingValue,
  type SettingDefinition,
  type SettingValue,
} from '../../lib/settings-catalogue.js'
import type { AuthContext } from '../../types/fastify.js'
import * as repo from './repository.js'
import type { ApprovalRulesBody } from './schema.js'

export type SettingWithDefinition = {
  key: string
  value: SettingValue
  type: SettingDefinition['type']
  min: number | null
  max: number | null
  values: readonly string[] | null
  locked: boolean
  description: string
  updatedAt: Date | null
  updatedByName: string | null
}

export async function list(): Promise<SettingWithDefinition[]> {
  const rows = await repo.listAll()
  const byKey = new Map(rows.map((row) => [row.key, row]))

  return SETTINGS_CATALOGUE.map((definition) => {
    const row = byKey.get(definition.key)
    return {
      key: definition.key,
      value: row?.value ?? definition.default,
      type: definition.type,
      min: definition.min ?? null,
      max: definition.max ?? null,
      values: definition.values ?? null,
      locked: definition.locked === true,
      description: definition.description,
      updatedAt: row?.updatedAt ?? null,
      updatedByName: row?.updatedByName ?? null,
    }
  })
}

export async function update(
  actor: AuthContext,
  input: { key: string; value: unknown },
): Promise<SettingWithDefinition> {
  const definition = findSetting(input.key)
  if (definition === undefined) {
    throw errors.validationFailed([{ path: 'key', message: `unknown setting: ${input.key}` }])
  }

  const value = validateSettingValue(definition, input.value)
  const before = await repo.findByKey(input.key)

  await withTransaction(async (tx) => {
    await repo.upsert(tx, input.key, value, actor.userId)

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'settings.updated',
      entity: 'setting',
      entityId: input.key,
      before: { value: before?.value ?? definition.default },
      after: { value },
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  const all = await list()
  const updated = all.find((setting) => setting.key === input.key)
  if (updated === undefined) throw errors.notFound('Setting')
  return updated
}

/**
 * The five rules in one form (plan section 7.13). Kept as its own endpoint
 * because the admin edits them together and a half-applied approval rule is
 * worse than none: they are written in one transaction.
 */
const APPROVAL_RULE_KEYS = {
  cartonThreshold: 'approval.cartonThreshold',
  requireOverrideApproval: 'approval.requireOverrideApproval',
  requireAdjustmentApproval: 'approval.requireAdjustmentApproval',
  countVarianceTolerance: 'approval.countVarianceTolerance',
  requireScanForOutflow: 'approval.requireScanForOutflow',
} as const

export async function approvalRules(): Promise<ApprovalRulesBody> {
  const rows = await repo.listAll()
  const byKey = new Map(rows.map((row) => [row.key, row.value]))

  return {
    cartonThreshold: Number(byKey.get(APPROVAL_RULE_KEYS.cartonThreshold) ?? 25),
    requireOverrideApproval: Boolean(byKey.get(APPROVAL_RULE_KEYS.requireOverrideApproval) ?? true),
    requireAdjustmentApproval: Boolean(
      byKey.get(APPROVAL_RULE_KEYS.requireAdjustmentApproval) ?? true,
    ),
    countVarianceTolerance: Number(byKey.get(APPROVAL_RULE_KEYS.countVarianceTolerance) ?? 2),
    requireScanForOutflow: Boolean(byKey.get(APPROVAL_RULE_KEYS.requireScanForOutflow) ?? true),
  }
}

export async function updateApprovalRules(
  actor: AuthContext,
  input: ApprovalRulesBody,
): Promise<ApprovalRulesBody> {
  const entries = Object.entries(APPROVAL_RULE_KEYS) as Array<
    [keyof typeof APPROVAL_RULE_KEYS, string]
  >

  // Validate every value before writing any of them.
  const validated = entries.map(([field, key]) => {
    const definition = findSetting(key)
    if (definition === undefined) throw errors.notFound('Setting')
    return { field, key, value: validateSettingValue(definition, input[field]) }
  })

  const before = await approvalRules()

  await withTransaction(async (tx) => {
    for (const entry of validated) {
      await repo.upsert(tx, entry.key, entry.value, actor.userId)
    }

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'settings.approval_rules_updated',
      entity: 'setting',
      entityId: 'approval_rules',
      before,
      after: input,
      requestId: actor.requestId,
      deviceId: actor.deviceId,
    })
  })

  return approvalRules()
}
