/**
 * English strings for admin: admin, settings.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const enAdmin: Record<string, unknown> = {
  "admin": {
    "loading": "Loading…",
    "cancel": "Cancel",
    "confirm": "Confirm",
    "forbidden": "This screen is not for your role.",
    "queue": {
      "title": "Approval queue",
      "waiting": "{{count}} waiting, oldest {{hours}}h",
      "late": "The oldest request has waited {{hours}}h",
      "empty": "Nothing is waiting.",
      "chamber": "Chamber",
      "selectChamber": "Select all",
      "clearChamber": "Clear",
      "produced": "Produced",
      "expires": "Expires",
      "asked": "Asked",
      "available": "Available now",
      "permit": "Permit",
      "selected": "{{count}} selected · {{cartons}} cartons",
      "approve": "Approve",
      "reject": "Reject",
      "confirmApprove": "Confirm approval",
      "confirmReject": "Confirm rejection",
      "note": "Note (optional)",
      "reason": "Reason",
      "result": "Result",
      "approved": "{{count}} approved · {{cartons}} cartons",
      "rejected": "{{count}} rejected",
      "item": "Item",
      "receiver": "Receiver",
      "storekeeper": "Storekeeper",
      "lines": "Lines",
      "permitLines": "Permit lines",
      "permitNote": "Approval note (optional)",
      "permitReason": "Reason for rejection",
      "permitDecided": "Permit approved",
      "permitRejected": "Permit rejected"
    },
    "reports": {
      "title": "Reports",
      "turnover": "Turnover",
      "age": "Average age (days)",
      "expired": "Expired cartons",
      "perDay": "Dispatches per day",
      "aging": "Waiting requests",
      "chamber": "Chamber",
      "count": "Count",
      "oldest": "Oldest (hours)",
      "permitGaps": "Missing permit numbers",
      "chamberId": "Chamber",
      "year": "Year",
      "check": "Check",
      "gapResult": "{{start}} to {{end}} · {{used}} used · {{missing}} missing",
      "expiry": "Expiry",
      "reconciliation": "Daily reconciliation",
      "reconciliationNote": "The system figures for the day, to sit beside the workbook.",
      "line": "Line",
      "cartons": "Cartons",
      "opening": "Opening",
      "inflow": "In",
      "outflow": "Out",
      "adjustmentIn": "Adjustment in",
      "adjustmentOut": "Adjustment out",
      "reversal": "Reversal",
      "closing": "Closing",
      "produced": "Produced",
      "expires": "Expires",
      "daysLeft": "Days left",
      "item": "Item",
      "daysOverdue": "{{days}} days overdue",
      "expiryLead": "Sorted by what expires soonest: dispatch the first row, and pull anything expired before it goes out.",
      "openBatch": "Open the batch in stock",
      "band": "Freshness",
      "print": "Print report",
      "movementsTitle": "Movements by period",
      "returned": "Returned",
      "storekeeperTitle": "Storekeeper",
      "excel": "Excel",
      "excelStock": "Excel — stock",
      "excelDailyManagement": "Excel — the daily report",
      "excelExpiry": "Excel — expiry",
      "groupBy": "Group by",
      "read": "Show",
      "totals": "Total",
      "rangeNote": "{{from}} to {{to}}",
      "pickStorekeeper": "Pick a storekeeper",
      "rangeInverted": "The start date is after the end date. Pick a valid range.",
      "group": {
        "day": "By day",
        "item": "By item",
        "warehouse": "By chamber",
        "type": "By type",
        "destination": "By destination"
      },
      "movementType": {
        "inflow": "Inbound",
        "outflow": "Outbound",
        "return": "Returned",
        "adjustment": "Adjustment",
        "reversal": "Reversal"
      },
      "movementCol": {
        "day": "Day",
        "item": "Item",
        "warehouse": "Chamber",
        "type": "Type",
        "key": "Period",
        "inflow": "Inflow",
        "outflow": "Outflow",
        "adjustmentIn": "Adjustment in",
        "adjustmentOut": "Adjustment out",
        "reversal": "Reversal",
        "net": "Net",
        "destination": "Destination"
      },
      "keeper": {
        "submissions": "Submissions",
        "approvals": "Approvals",
        "rejections": "Rejections",
        "adjustments": "Adjustments"
      },
      "daily": {
        "title": "Daily movement",
        "mode": "Read",
        "modeDay": "One day",
        "modeRange": "A range",
        "from": "From",
        "to": "To",
        "printNote": "When printed, every day starts its own page, and a day with no movement is left out.",
        "day": "Day",
        "read": "Show",
        "item": "Item",
        "inflow": "In",
        "outflow": "Out",
        "returned": "Return",
        "total": "Total cartons",
        "sum": "Total",
        "hint": "Pick a day or a range, then show the movement.",
        "empty": "No movements recorded on this day."
      },
      "slowTitle": "Slow-moving stock",
      "slowLead": "Batches that still hold stock and have had nothing leave them for {{days}} days or more, next to their expiry. The list is read-only, and the number of days is a setting.",
      "slowEmpty": "No batch with stock has sat for {{days}} days or more.",
      "slowLastOut": "Last outflow",
      "slowNever": "Never left",
      "slowIdle": "Days without outflow"
    },
    "audit": {
      "lead": "Everything that happened in the system: who did it, when, and to which record.",
      "title": "Audit log",
      "filterBy": "Filter by date",
      "from": "From",
      "to": "To",
      "refresh": "Refresh",
      "count_one": "{{count}} row",
      "count_other": "{{count}} rows",
      "when": "When",
      "who": "Who",
      "action": "Action",
      "entity": "Entity",
      "verify": "Verify the log",
      "verifying": "Verifying…",
      "verifyOk_one": "The log is intact: one row checked and its link holds.",
      "verifyOk_other": "The log is intact: {{count}} rows checked and every link holds.",
      "verifyBroken_one": "The log breaks at row {{id}}: no row before it is intact.",
      "verifyBroken_other": "The log breaks at row {{id}}: {{count}} rows before it are intact.",
      "verifyFailed": "The check could not finish.",
      "verifyEmpty": "No rows in this period to check.",
      "pagerState": "Page {{page}} of {{pages}} · {{total}} rows",
      "noteCleared": "Note cleared",
      "count": {
        "one": "{{count}} entry",
        "other": "{{count}} entries"
      },
      "verifyOk": "The chain checks out so far ({{count}} entries verified)",
      "verifyBroken": "The chain breaks at entry {{id}} ({{count}} entries verified)"
    },
    "approvals": {
      "summary": "{{count}} waiting, oldest {{hours}}h",
      "waiting": "waiting {{hours}}h"
    }
  },
  "settings": {
    "label": {
      "companyName": "Company name",
      "cartonThreshold": "Approval threshold (cartons)"
    },
    "title": "Settings",
    "sub_one": "{{count}} setting · every change is recorded against your name",
    "sub_other": "{{count}} settings · every change is recorded against your name",
    "save": "Save",
    "saved": "Saved",
    "saveAll": "Save changes",
    "saving": "Saving…",
    "saveBar": "Save the settings changes",
    "allSaved": "Everything is saved",
    "savedCount_one": "Saved 1 setting",
    "savedCount_other": "Saved {{count}} settings",
    "unsaved_one": "1 unsaved change",
    "unsaved_other": "{{count}} unsaved changes",
    "unsavedMark": "Unsaved",
    "badNumber": "Enter a number",
    "locked": "Locked",
    "updatedBy": "Last changed by {{name}}",
    "empty": "No settings",
    "error": "Could not load the settings",
    "colState": "State",
    "company": {
      "title": "The company on the paper",
      "hint": "The name, address, phone and register print in the header of every document. The logo is PNG, JPEG or WebP, at most 2 MB, and it shows in the app header and on every sheet.",
      "upload": "Upload the logo",
      "none": "No logo uploaded; the app draws its own mark.",
      "uploaded": "The logo is saved.",
      "tooBig": "The image is larger than 2 MB. Shrink it and upload it again.",
      "failed": "The logo was not uploaded. Try a PNG or a JPEG.",
      "tooBigServer": "The server refused the image: it is over 2 MB. Shrink it and upload it again.",
      "wrongType": "The server refused the format: it must be PNG, JPEG or WebP.",
      "unreachable": "The request never reached the server. Check the network and that the server is running, then try again."
    },
    "items": {    "section": {
      "expiry": "Expiry and alerts",
      "expiryHint": "When the system warns you before stock goes off.",
      "stock": "Stock",
      "stockHint": "Balance rules and slow-moving stock.",
      "approval": "Approvals and limits",
      "approvalHint": "What needs a decision, and when.",
      "permits": "Permits",
      "permitsHint": "Permit numbering and the warnings on them.",
      "session": "Sign-in and sessions",
      "sessionHint": "When the screen locks itself.",
      "files": "Files",
      "filesHint": "Upload size and how long files are kept.",
      "backup": "Backup",
      "backupHint": "When it warns you that the backup is late.",
      "system": "System",
      "systemHint": "General settings."
    },
    "dangerZone": "Danger zone",

      "expiry__thresholds__red": {
        "label": "Red band upper bound, in days before expiry",
        "hint": "Days before expiry at which a batch is marked red."
      },
      "expiry__notifyDays": {
        "label": "Warn about expiry this many days ahead",
        "hint": "The bell shows a batch this many days before its expiry date"
      },
      "expiry__thresholds__orange": {
        "label": "Orange band upper bound, in days before expiry",
        "hint": "Days before expiry at which a batch is marked orange."
      },
      "expiry__thresholds__yellow": {
        "label": "Yellow band upper bound, in days before expiry",
        "hint": "Days before expiry at which a batch is marked yellow, to keep an eye on."
      },
      "stock__slowMovingDays": {
        "label": "Slow-moving after (days with no outflow)",
        "hint": "A batch with stock and no outflow for this many days is named on the slow-moving list."
      },
      "session__idleLockMinutes": {
        "label": "Lock the screen after (minutes unused)",
        "hint": "0 means never. With an unsaved permit on screen the lock waits four times as long, and nothing typed is lost."
      },
      "approval__cartonThreshold": {
        "label": "Outflow above this many cartons needs approval",
        "hint": "0 means every dispatch needs approval."
      },
      "approval__requireOverrideApproval": {
        "label": "Any dispatch that used an override needs approval",
        "hint": "Dispatching over a batch balance needs a decision before it counts."
      },
      "approval__requireAdjustmentApproval": {
        "label": "Adjustments always need approval",
        "hint": "Any adjustment to a balance needs the admin to approve it."
      },
      "approval__countVarianceTolerance": {
        "label": "A count variance above this many cartons needs approval",
        "hint": "A bigger difference than this needs approval."
      },
      "approval__requireScanForOutflow": {
        "label": "Permit scan required before approval",
        "hint": "Nothing is dispatched until the barcode is scanned, so a dispatch is never just words."
      },
      "approval__requireApprovalOutsideAssigned": {
        "label": "Movements outside the storekeeper chambers need approval",
        "hint": "A dispatch from a chamber the storekeeper does not hold needs a decision."
      },
      "approval__agingHours": {
        "label": "When a pending submission appears on the aging list, in hours",
        "hint": "How many hours before a request counts as late and shows in the office alerts."
      },
      "stock__allowNegativeOverride": {
        "label": "Must stay off; shown so it is visible and locked",
        "hint": "Locked: it stays off. It is shown here only so you know it exists."
      },
      "permits__scope": {
        "label": "Permit number uniqueness scope",
        "hint": "One permit number series per chamber per year."
      },
      "permits__gapWarningThreshold": {
        "label": "Warn when a permit number is this far below the highest",
        "hint": "Warns when the run of permit numbers has a gap bigger than this."
      },
      "files__maxUploadMb": {
        "label": "Attachment size limit in megabytes",
        "hint": "The largest file the import or an image upload will accept."
      },
      "files__pdfRetentionMonths": {
        "label": "How long generated PDFs are kept, in months",
        "hint": "How long generated PDFs are kept before they are deleted."
      },
      "backup__warnAfterHours": {
        "label": "Health turns amber after this many hours without a backup",
        "hint": "Warns in the bell when the backup is later than this."
      },
      "backup__failAfterHours": {
        "label": "Health turns red after this many hours without a backup",
        "hint": "Past this, the backup counts as failed and says so plainly."
      },
      "sync__offlineStaleHours": {
        "label": "A queued item older than this is held for review",
        "hint": "After this long offline, the stock on the device is treated as stale and you are warned."
      },
      "sync__minAppVersion": {
        "label": "Phones below this version are told to update",
        "hint": "Older devices are asked to update."
      },
      "ui__defaultLocale": {
        "label": "Default interface language",
        "hint": "The screen language a new account starts in."
      },
      "report__dailyHour": {
        "label": "Hour of the day the daily report is generated",
        "hint": "The hour the daily report is prepared automatically."
      },
      "company__nameAr": {
        "label": "Company name on the paper (Arabic)",
        "hint": "Printed in the header of every document"
      },
      "company__nameEn": {
        "label": "Company name on the paper (English)",
        "hint": "Printed on the English copy"
      },
      "company__address": {
        "label": "Address",
        "hint": "One line under the name; empty draws no line"
      },
      "company__phone": {
        "label": "Phone",
        "hint": "The number printed on the header of permits and reports."
      },
      "company__registerNo": {
        "label": "Commercial register number",
        "hint": "The commercial register number printed on paper documents."
      },
      "company__logoPath": {
        "label": "Logo",
        "hint": "Set by uploading an image, not by typing"
      }
    },
    "choice": {
      "per_warehouse_year": "Per chamber, per year",
      "ar": "Arabic",
      "en": "English"
    },
    "yes": "Yes",
    "no": "No",
    "lead": "Store settings: every number here changes how the system behaves. Change what you need and save.",
    "sub": {
      "one": "{{count}} setting",
      "other": "{{count}} settings"
    },
    "reset": {
      "title": "Wipe all data",
      "body": "Empties the warehouse: items, chambers, batches, balances, movements, permits, counts, imports and the audit trail. There is no undo except the copy taken before the wipe, and that copy is checked before anything is deleted.",
      "keeps": "What stays: your own account, the settings, and the reference lists (categories and destinations).",
      "counts": "Tables that are emptied: {{tables}}",
      "press": "Wipe all data",
      "password": "Your password",
      "confirm": "Confirm the wipe",
      "working": "Wiping...",
      "cancel": "Cancel",
      "done": "Done. The copy is saved at:"
    },
    "account": {
      "title": "Your password",
      "note": "Change your own password here. It no longer sits on every screen."
    }
  }
}
