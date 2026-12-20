/**
 * English strings for permits: permits, approvals, queue, conflict.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const enPermits: Record<string, unknown> = {
  "permits": {
    "noMatch": {
      "title": "No permit matches those filters",
      "body": "Change the status or the dates, or clear the filters to see every permit.",
      "clear": "Clear filters"
    },
    "lead": "Dispatch permits: what was recorded, what is waiting for a decision, and what was cancelled.",
    "note": {
      "label": "Permit note",
      "placeholder": "Write a note that stays with the permit",
      "notPrinted": "The note is not printed on the paper.",
      "save": "Save note",
      "saved": "Note saved",
      "empty": "No note"
    },
    "rejection": {
      "title": "Reason for rejection",
      "none": "No reason was written",
      "by": "Rejected by {{name}}"
    },
    "title": "Permits",
    "sub": "{{count}} permits",
    "add": "New permit",
    "search": "Search",
    "searchPlaceholder": "Permit number or pass number",
    "lineProduced": "Produced {{date}}",
    "lineExpires": "Expires {{date}}",
    "lineBy": "Recorded by {{name}}",
    "matchedPermit": "Matched the permit number",
    "matchedPass": "Matched the pass number: {{no}}",
    "error": "The permits could not be loaded.",
    "empty": {
      "title": "No matching permits",
      "body": "Try another number."
    },
    "pick": "Pick a permit from the list to see its lines.",
    "showingOf": "Showing {{shown}} of {{total}} batches. Narrow the search to reach the rest.",
    "showingItems": "Showing {{shown}} of {{total}} items. Use the search to reach the rest.",
    "detail": {
      "close": "Close permit"
    },
    "unsaved": {
      "title": "There is typing that was not saved",
      "body": "The note or the corrected permit you typed has not been saved. Closing now throws it away.",
      "keep": "Keep writing",
      "leave": "Close and discard"
    },
    "col": {
      "number": "Permit no",
      "date": "Date",
      "direction": "Direction",
      "lines": "Lines",
      "lineCount_one": "{{count}} line",
      "lineCount_other": "{{count}} lines",
      "lineCount_zero": "No lines",
      "qty": "Quantity",
      "status": "Status",
      "storekeeper": "Storekeeper",
      "receiver": "Receiver",
      "chamber": "Chamber",
      "item": "Item",
      "batch": "Batch",
      "production": "Production",
      "expiry": "Expiry",
      "remove": "Remove",
      "lineCount": {
        "one": "{{count}} line",
        "other": "{{count}} lines"
      },
      "destination": "Destination"
    },
    "status": {
      "draft": "Draft",
      "pending": "Pending",
      "approved": "Approved",
      "rejected": "Rejected",
      "conflict": "Needs a decision"
    },
    "direction": {
      "inflow": "Inflow",
      "outflow": "Outflow",
      "return": "Return",
      "adjustment": "Adjustment",
      "reversal": "Reversal"
    },
    "createTitle": "New permit",
    "form": {
      "date": "Permit date",
      "receiver": "Receiver",
      "create": "Create the permit",
      "addLine": "Add the line",
      "destination": "Destination",
      "destinationNone": "No destination"
    },
    "addLine": "Add a line",
    "pickBatch": "Pick the batch",
    "pager": {
      "label": "Pages",
      "prev": "Previous",
      "next": "Next",
      "state": "Page {{page}} of {{pages}} · {{total}} permits"
    },
    "pickItem": "The item",
    "pickItemHint": "Pick an item that has stock",
    "pickItemHintIn": "Pick any item: an inbound permit is what adds stock",
    "noChambersForItem": "No chamber holds this item yet, so there is no batch to add to. Create a batch for it first, then it appears here.",
    "available": "Available",
    "removeLine": "Remove line",
    "lineRemoved": "Line removed.",
    "committedOnLine": "{{committed}} of it is already on this permit; what is left is what you see here.",
    "lineMoved": "That line already became a movement, so it cannot be deleted. Reverse the movement instead.",
    "print": "Print the permit",
    "share": "Share PDF",
    "attachments": {
      "title": "Paper permit scans",
      "add": "Attach photo",
      "uploading": "Uploading…",
      "uploaded": "Permit photo attached",
      "empty": "No scans attached to this permit yet.",
      "loadError": "Could not load permit scans.",
      "uploadError": "Could not upload photo. Try again."
    },
    "printEn": "Print English copy",
    "send": "Send for approval",
    "sent": "The permit went for approval.",
    "nothingToSend": "Add at least one line before sending.",
    "noBatches": "No batch has stock yet. Import the stock file or add a batch first.",
    "batchesFailed": "The batches could not be loaded. Try again.",
    "badNumber": "Enter the permit number.",
    "badDate": "Pick a real permit date.",
    "errSummary": "Some fields need fixing",
    "badQty": "The quantity must be more than zero.",
    "lineDirectionMismatch": "This permit is {{header}}; a {{line}} line does not belong on it.",
    "lineBeforeHeader": "A line cannot be dated before the permit ({{date}}).",
    "lineAdded": "Line added.",
    "created": "Permit {{no}} created as a draft.",
    "withOthers": "with {{names}}",
    "alsoNamed": "(+ {{names}})",
    "open": "Open",
    "locked": "The permit is no longer a draft, so it takes no new lines.",
    "reject": {
      "button": "Reject permit",
      "title": "Reason for rejection",
      "hint": "Write why it is rejected. It stays with the permit and shows in the audit log.",
      "confirm": "Confirm rejection",
      "cancel": "Back",
      "tooShort": "Write a reason of at least three characters.",
      "done": "Permit rejected"
    },
    "filter": {
      "status": "Status",
      "anyStatus": "Any status",
      "direction": "Direction",
      "anyDirection": "Any direction",
      "from": "From date",
      "to": "To date",
      "clear": "Clear filters"
    },
    "edit": {
      "open": "Edit the permit",
      "title": "Edit the permit",
      "hint": "The header can be corrected while the permit is a draft or waiting for approval. Once it is approved it is not edited, it is cancelled. The permit date carries its lines with it.",
      "save": "Save",
      "saved": "Permit updated.",
      "duplicate": "Another permit already holds that number this year. Pick a different one.",
      "beforeHeader": "A line on this permit is dated before the new date, so the permit cannot move past it."
    },
    "remove": {
      "open": "Delete the permit",
      "title": "Delete the permit",
      "body": "This permit never wrote a movement, so deleting it releases its number for the right one. The whole document is kept in the audit log.",
      "confirm": "Delete",
      "cancel": "Keep it",
      "done": "Permit {{no}} deleted and its number released.",
      "refused": "This permit is in the ledger, so it is not deleted. Cancel it instead."
    },
    "reverse": {
      "open": "Cancel the whole permit",
      "title": "Why it is cancelled",
      "hint": "Every line is reversed in one action and the stock goes back to what it was.",
      "confirm": "Cancel the permit",
      "cancel": "Keep it",
      "tooShort": "Write the reason.",
      "done": "The permit was cancelled and the stock came back.",
      "partial": "{{done}} lines reversed; {{skipped}} had already been reversed.",
      "already": "Every line of this permit is already reversed.",
      "notApproved": "This permit is not approved yet, so there is no movement to undo."
    },
    "reversed": {
      "pill": "Cancelled",
      "title": "This permit is cancelled",
      "body": "{{reversed}} of {{total}} lines reversed; the stock came back.",
      "by": "Cancelled by {{name}}"
    }
  },
  "approvals": {
    "lead": "Every dispatch waiting for a decision: open the card, read the item, the chamber and the destination, then decide.",
    "cartons": "cartons",
    "item": "Item",
    "chamber": "Chamber",
    "destination": "Destination",
    "noDestination": "No destination",
    "requester": "Asked by",
    "expiry": "Expires",
    "confirmApprove": "Approve this permit?",
    "confirmReject": "Reject this permit?",
    "confirmBody": "Permit {{permit}}, {{qty}} cartons. Check it before you decide.",
    "reasonReject": "Reason for refusing (optional)",
    "reasonApprove": "Note on the approval (optional)",
    "reasonHint": "A word for the storekeeper",
    "approveNow": "Confirm approval",
    "rejectNow": "Confirm refusal",
    "title": "Waiting for a decision",
    "empty": "Nothing waiting",
    "emptyHint": "Anything that needs your approval appears here, oldest first.",
    "loading": "Loading requests…",
    "errorTitle": "Could not load requests",
    "errorBody": "The request did not arrive. Check the network and try again.",
    "retry": "Try again",
    "approved": "Approved",
    "failed": "The decision was not carried out: {{reason}}",
    "rejected": "Rejected",
    "summary": "{{count}} waiting, oldest {{hours}}h",
    "waiting": "waiting {{hours}}h",
    "approve": "Approve",
    "reject": "Reject",
    "reason": "Reason for rejection",
    "lines_one": "{{count}} line",
    "lines_other": "{{count}} lines",
    "shortLine": "Short line",
    "shortLines_one": "{{count}} short line",
    "shortLines_other": "{{count}} short lines",
    "shortLinesNotice": "The marked lines ask for more than their batch holds. Approval is not blocked: the balance goes below zero and is corrected later.",
    "lineBalance": "Available {{balance}}",
    "lines": {
      "one": "{{count}} line",
      "other": "{{count}} lines"
    }
  },
  "queue": {
    "state": {
      "pending": "Pending"
    },
    "title": "Approval queue",
    "sub": "{{count}} waiting, oldest {{hours}}h",
    "subEmpty": "Nothing is waiting",
    "col": {
      "permit": "Permit",
      "date": "Date",
      "destination": "Destination",
      "items": "Items",
      "cartons": "Cartons",
      "waiting": "Waiting",
      "state": "State"
    },
    "detail": "Selected permit",
    "selectHint": "Pick a permit to see its lines and decide it.",
    "approve": "Approve",
    "reject": "Reject",
    "approveSelected": "Approve selected",
    "selectAll": "Select all",
    "loading": "Loading the queue…",
    "empty": "No permits are waiting",
    "emptyHint": "Everything the storekeepers recorded has been approved or rejected.",
    "error": "Could not load the queue"
  },
  "conflict": {
    "title": "Quantity changed",
    "body": "The requested quantity no longer matches the stock. Check the difference, then choose.",
    "requested": "Requested",
    "current": "In stock",
    "reason": "Reason",
    "unknown": "Balance unreadable",
    "refresh": "Refresh quantity",
    "reduce": "Reduce to available",
    "cancel": "Cancel request",
    "duplicate": {
      "title": "Permit number already used",
      "body": "That permit number is already recorded.",
      "back": "Back to the dispatch"
    },
    "reasons": {
      "BATCH_CHANGED": "Batch balance changed",
      "INSUFFICIENT_STOCK": "Balance will go negative",
      "BATCH_EXPIRED": "Batch expired"
    }
  }
}
