/**
 * English strings for counts: counts.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const enCounts: Record<string, unknown> = {
  "counts": {
    "opened": "تم فتح جرد جديد",
    "closed": "تم قفل الجرد",
    "title": "Stock count",
    "sub": "Count what is in the chamber; the system works out the difference and settles it with a clear reason.",
    "filter": "Status",
    "allStatuses": "All statuses",
    "list": "Counts",
    "empty": "No counts yet. Open one above.",
    "pagerState": "Page {{page}} of {{pages}} · {{total}} counts",
    "status": {
      "draft": "Open",
      "closed": "Closed"
    },
    "col": {
      "chamber": "Chamber",
      "opened": "Opened",
      "by": "Opened by",
      "lines": "Items",
      "counted": "Counted",
      "differences": "Differences",
      "status": "Status",
      "item": "Item",
      "expiry": "Expiry",
      "book": "Book",
      "countedQty": "Counted",
      "diff": "Difference"
    },
    "new": {
      "title": "New count",
      "chamber": "Chamber",
      "pick": "Pick a chamber",
      "note": "Note (optional)",
      "open": "Open the count",
      "hint": "Opening copies the book balance of every item in the chamber. One open count per chamber."
    },
    "detail": {
      "title": "Count of {{chamber}}",
      "sub": "{{status}} · opened {{opened}} by {{by}}",
      "back": "Back",
      "lines": "Count lines",
      "refresh": "Refresh the items",
      "net": "Net difference",
      "stale": "The book moved on {{count}} items after this count opened. Refresh before closing.",
      "moved": "book moved",
      "close": "Close the count",
      "cancel": "Cancel the count",
      "notSaved": "The quantity was not saved: {{item}}",
      "badQty": "That is not a quantity: {{item}}",
      "closeStopped": "The count was not closed: {{count}} lines did not save. Fix the lines marked and try again.",
      "closedLine": "Closed by {{by}} on {{at}}."
    },
    "close": {
      "title": "Close the count",
      "body": "{{differences}} differences become adjustment movements with the reason \"جرد فعلي\", and the book ends up matching what was counted. Net difference {{net}}. Closing cannot be undone.",
      "note": "Reason or note written on the movements (optional)",
      "confirm": "Close and settle"
    },
    "cancel": {
      "title": "Cancel the count",
      "body": "This open count is deleted and leaves no trace in the balances. The numbers already typed are lost.",
      "confirm": "Delete the count"
    },
    "sheet": {
      "title": "Count sheet",
      "blankTitle": "A blank count sheet",
      "blankHint": "Print a blank sheet for a chamber without opening a count. The lines are the ones the count will hold once you open it.",
      "openBlank": "Print a blank sheet",
      "printSheet": "Print the sheet",
      "print": "Print",
      "back": "Back",
      "chamber": "Chamber",
      "count": "Count",
      "noCount": "no count open",
      "date": "Date",
      "lines": "Lines",
      "lineNo": "#",
      "itemCode": "Item code",
      "item": "Item",
      "production": "Produced",
      "expiry": "Expires",
      "qty": "Count",
      "note": "Note",
      "countedBy": "Counted by",
      "signature": "Signature",
      "printedFrom": "Printed from the system record",
      "foot": "Write the cartons in the count column. The sheet carries no book balance on purpose, so the count comes from the chamber, not the screen."
    }
  }
}
