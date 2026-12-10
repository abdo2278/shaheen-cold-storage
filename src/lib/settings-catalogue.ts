/**
 * The settings catalogue (plan appendix A, table 102).
 *
 * Settings are data, not code (plan section 5.1): a threshold changes without a
 * deployment. The table in the database holds the value; this file holds the
 * type, the default and the bounds, so PATCH /settings can refuse a value that
 * would break the rules that read it.
 *
 * The defaults here and the rows inserted by migration 015_settings.sql are the
 * same list. A test asserts they agree, so the two cannot drift apart.
 */
import { errors } from './errors.js'

export type SettingValue = number | boolean | string

export type SettingDefinition = {
  key: string
  type: 'integer' | 'boolean' | 'enum' | 'string'
  default: SettingValue
  /** Inclusive bounds for type 'integer'. */
  min?: number
  max?: number
  /** Allowed values for type 'enum'. */
  values?: readonly string[]
  /** Pattern for type 'string'. */
  pattern?: RegExp
  /** A string that may be cleared. An address or a logo can be unset; a name
   * cannot, because a page with no name on it is a mistake, not a setting. */
  allowEmpty?: boolean
  /** A locked setting is visible but cannot be changed through the API. */
  locked?: boolean
  description: string
}

export const SETTINGS_CATALOGUE: readonly SettingDefinition[] = [
  {
    key: 'expiry.thresholds.red',
    type: 'integer',
    default: 30,
    min: 1,
    max: 365,
    description: 'Red band upper bound, in days before expiry',
  },
  {
    key: 'expiry.thresholds.orange',
    type: 'integer',
    default: 60,
    min: 1,
    max: 365,
    description: 'Orange band upper bound, in days before expiry',
  },
  {
    key: 'expiry.thresholds.yellow',
    type: 'integer',
    default: 90,
    min: 1,
    max: 365,
    description: 'Yellow band upper bound, in days before expiry',
  },
  {
    // The bell's own lead time, separate from the colour bands: a warning "a
    // month ahead" should not move when the owner changes what red means.
    key: 'expiry.notifyDays',
    type: 'integer',
    default: 30,
    min: 1,
    max: 365,
    description: 'Days before expiry the bell warns about a batch',
  },
  {
    // الأصناف الراكدة: a batch with stock still on it and no outflow for this many
    // days is named on the slow-moving list, next to its expiry date. Sixty days
    // is two months of nothing leaving, which in a cold store is a decision, not
    // a quiet week.
    key: 'stock.slowMovingDays',
    type: 'integer',
    default: 60,
    min: 1,
    max: 365,
    description: 'Days with no outflow before a batch is named on the slow-moving list',
  },
  {
    // The idle lock. The screen covers itself after this many minutes with no
    // touch, key or scroll, and the password opens it again. 0 turns it off.
    key: 'session.idleLockMinutes',
    type: 'integer',
    default: 30,
    min: 0,
    max: 480,
    description: 'Minutes without activity before the screen locks; 0 means never',
  },
  {
    key: 'approval.cartonThreshold',
    type: 'integer',
    default: 25,
    min: 0,
    max: 10000,
    description: 'Outflow above this many cartons needs approval; 0 means every outflow needs it',
  },
  {
    key: 'approval.requireOverrideApproval',
    type: 'boolean',
    default: true,
    description: 'Any dispatch that used an override needs approval',
  },
  {
    key: 'approval.requireAdjustmentApproval',
    type: 'boolean',
    default: true,
    description: 'Adjustments always need approval when true',
  },
  {
    key: 'approval.countVarianceTolerance',
    type: 'integer',
    default: 2,
    min: 0,
    max: 1000,
    description: 'A count variance above this many cartons needs approval',
  },
  {
    key: 'approval.requireScanForOutflow',
    type: 'boolean',
    default: true,
    description: 'Permit scan required before approval',
  },
  {
    key: 'approval.requireApprovalOutsideAssigned',
    type: 'boolean',
    default: true,
    description: 'Movements outside the storekeeper assigned chambers need approval',
  },
  {
    key: 'approval.agingHours',
    type: 'integer',
    default: 24,
    min: 1,
    max: 168,
    description: 'When a pending submission appears on the aging list, in hours',
  },
  {
    key: 'stock.allowNegativeOverride',
    type: 'boolean',
    default: false,
    locked: true,
    description: 'Must stay false; the setting exists so it is visible and locked',
  },
  {
    key: 'permits.scope',
    type: 'enum',
    default: 'per_warehouse_year',
    values: ['per_warehouse_year'],
    description: 'Permit number uniqueness scope (plan section 5.11)',
  },
  {
    key: 'permits.gapWarningThreshold',
    type: 'integer',
    default: 10,
    min: 1,
    max: 1000,
    description: 'Warn when a permit number is this far below the highest for the chamber and year',
  },
  {
    key: 'files.maxUploadMb',
    type: 'integer',
    default: 10,
    min: 1,
    max: 20,
    description: 'Attachment size limit in megabytes',
  },
  {
    key: 'files.pdfRetentionMonths',
    type: 'integer',
    default: 24,
    min: 1,
    max: 120,
    description: 'How long generated PDFs are kept',
  },
  {
    key: 'backup.warnAfterHours',
    type: 'integer',
    default: 26,
    min: 1,
    max: 168,
    description: 'Health page turns amber after this many hours without a backup',
  },
  {
    key: 'backup.failAfterHours',
    type: 'integer',
    default: 48,
    min: 1,
    max: 168,
    description: 'Health page turns red after this many hours without a backup',
  },
  {
    key: 'sync.offlineStaleHours',
    type: 'integer',
    default: 12,
    min: 1,
    max: 72,
    description: 'A queued item older than this is held for review instead of applied',
  },
  {
    key: 'sync.minAppVersion',
    type: 'string',
    default: '1.0.0',
    pattern: /^\d+\.\d+\.\d+$/,
    description: 'Phones below this version are told to update',
  },
  {
    key: 'ui.defaultLocale',
    type: 'enum',
    default: 'ar',
    values: ['ar', 'en'],
    description: 'Default interface language',
  },
  {
    key: 'report.dailyHour',
    type: 'integer',
    default: 6,
    min: 0,
    max: 23,
    description: 'Hour of the day the daily report is generated',
  },
  // The company on the paper (migration 086). Typed once here and printed in the
  // header band of every document, so a sheet that leaves the warehouse carries
  // the name, the address, the phone and the commercial register it should.
  {
    key: 'company.nameAr',
    type: 'string',
    default: 'ثلاجة الإسلامية 1',
    description: 'The company name printed on every document in Arabic',
  },
  {
    key: 'company.nameEn',
    type: 'string',
    default: 'shaheen group',
    description: 'The company name printed on every document in English',
  },
  {
    key: 'company.address',
    type: 'string',
    default: '',
    allowEmpty: true,
    description: 'The address printed under the name; empty means the line is not drawn',
  },
  {
    key: 'company.phone',
    type: 'string',
    default: '',
    allowEmpty: true,
    description: 'The phone printed under the name',
  },
  {
    key: 'company.registerNo',
    type: 'string',
    default: '',
    allowEmpty: true,
    description: 'The commercial register number printed under the name',
  },
  {
    key: 'company.logoPath',
    type: 'string',
    default: '',
    allowEmpty: true,
    locked: true,
    description: 'Set by uploading the logo, never typed',
  },
]

const BY_KEY = new Map(SETTINGS_CATALOGUE.map((definition) => [definition.key, definition]))

export function findSetting(key: string): SettingDefinition | undefined {
  return BY_KEY.get(key)
}

/**
 * Refuses an unknown key or a value outside the bounds, with the same 422 shape
 * as any other validation failure (plan section 7.21: "422 unknown key or out
 * of range").
 */
export function validateSettingValue(definition: SettingDefinition, value: unknown): SettingValue {
  if (definition.locked) {
    throw errors.validationFailed([
      { path: 'value', message: `${definition.key} is locked and cannot be changed` },
    ])
  }

  switch (definition.type) {
    case 'integer': {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw errors.validationFailed([{ path: 'value', message: 'value must be a whole number' }])
      }
      if (definition.min !== undefined && value < definition.min) {
        throw errors.validationFailed([
          { path: 'value', message: `value must be at least ${definition.min}` },
        ])
      }
      if (definition.max !== undefined && value > definition.max) {
        throw errors.validationFailed([
          { path: 'value', message: `value must be at most ${definition.max}` },
        ])
      }
      return value
    }

    case 'boolean': {
      if (typeof value !== 'boolean') {
        throw errors.validationFailed([{ path: 'value', message: 'value must be true or false' }])
      }
      return value
    }

    case 'enum': {
      if (typeof value !== 'string' || !definition.values?.includes(value)) {
        throw errors.validationFailed([
          { path: 'value', message: `value must be one of: ${definition.values?.join(', ')}` },
        ])
      }
      return value
    }

    case 'string': {
      if (typeof value !== 'string') {
        throw errors.validationFailed([{ path: 'value', message: 'value must be a non-empty string' }])
      }
      if (value.length === 0 && definition.allowEmpty !== true) {
        throw errors.validationFailed([{ path: 'value', message: 'value must be a non-empty string' }])
      }
      if (definition.pattern && !definition.pattern.test(value)) {
        throw errors.validationFailed([
          { path: 'value', message: `value must match ${definition.pattern.source}` },
        ])
      }
      return value
    }
  }
}
