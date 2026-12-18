/**
 * English strings for bell: bell.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const enBell: Record<string, unknown> = {
  "bell": {
    "title": "Notifications",
    "empty": "Nothing needs your attention now",
    "dismiss": "Dismiss",
    "total": "{{count}} alerts",
    "source": {
      "negative_balance": "Balance below zero",
      "at_or_below_minimum": "At or below the minimum",
      "zero_in_chamber": "None left in the chamber",
      "expiring": "Close to expiry",
      "expiring_summary": "Expiring within the month",
      "expired": "Expired",
      "permit_pending": "Permit waiting for a decision",
      "permit_rejected": "Permit rejected",
      "account_locked": "Account locked",
      "import_rejected": "Import with refused rows",
      "reconciliation_difference": "Workbook and ledger disagree",
      "opening_missing": "Chamber with no opening count"
    },
    "detail": {
      "negative": "{{item}} in chamber {{chamber}}: {{qty}} cartons",
      "minimum": "{{item}} in chamber {{chamber}}: {{qty}} of {{min}}",
      "zero": "{{item}} in chamber {{chamber}}: none left",
      "expiring": "{{item}} in chamber {{chamber}}: {{qty}} cartons, {{days}} days left",
      "expired": "{{item}} in chamber {{chamber}}: {{qty}} cartons, expired {{days}} days ago",
      "expiringSummary_one": "One batch expires within {{days}} days: {{cartons}} cartons",
      "expiringSummary_other": "{{count}} batches expire within {{days}} days: {{cartons}} cartons",
      "permitPending": "Permit {{no}} waiting {{days}} days · {{lines}} lines",
      "permitRejected": "Permit {{no}}: {{reason}}",
      "accountLocked": "{{username}} locked until {{until}} after {{count}} failed attempts",
      "importRejected": "{{file}}: {{rows}} rows refused, open the import to review them",
      "reconciliation": "{{file}}: {{checks}} checks did not pass between the workbook and the ledger",
      "openingMissing_one": "Chamber {{chamber}}: one batch with no opening count",
      "openingMissing_other": "Chamber {{chamber}}: {{count}} batches with no opening count"
    }
  }
}
