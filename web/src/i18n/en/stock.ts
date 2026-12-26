/**
 * English strings for stock: items, itemDetail, batches, chambers, viewer, search.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const enStock: Record<string, unknown> = {
  "items": {
    "noMatch": {
      "title": "No item matches that",
      "body": "Try another word, or clear the search and the category to see the whole catalogue.",
      "clear": "Clear search and category"
    },
    "lead": "The item catalogue: how many cartons of each, in which chamber, and what expires first.",
    "card": {
      "cartons": "cartons",
      "noStock": "In no chamber",
      "noExpiry": "No batches",
      "stopped": "Stopped"
    },
    "sort": {
      "label": "Sort",
      "expiry": "Nearest expiry",
      "qty": "Most stock",
      "name": "Name"
    },
    "detail": {
      "chambers": "Chambers",
      "batches": "Batches",
      "dispatch": "Dispatch",
      "receive": "Receive",
      "edit": "Edit details"
    },
    "title": "Items",
    "sub_one": "{{count}} item",
    "sub_other": "{{count}} items",
    "subEmpty": "No items yet",
    "search": "Search",
    "searchPlaceholder": "Name or code",
    "category": "Category",
    "allCategories": "All categories",
    "col": {
      "item": "Item",
      "code": "Code",
      "category": "Category",
      "shelfLife": "Shelf life",
      "state": "State",
      "action": "Action"
    },
    "open": "Open item",
    "months_one": "{{count}} month",
    "months_other": "{{count}} months",
    "monthsNone": "No shelf life",
    "state": {
      "active": "Active",
      "stopped": "Stopped"
    },
    "add": "New item",
    "edit": "Edit",
    "createTitle": "New item",
    "pick": "Pick an item from the list to edit it.",
    "readOnly": "Read only: editing needs the master data permission.",
    "empty": {
      "title": "No matching items",
      "body": "Try another name or another category."
    },
    "error": "The item list could not be loaded.",
    "pagerState": "Page {{page}} of {{pages}} · {{total}} items",
    "form": {
      "code": "Code",
      "codeHelp": "Uppercase letters, digits and a dash, such as CHK-07",
      "nameAr": "Name in Arabic",
      "nameEn": "Name in English (optional)",
      "category": "Category",
      "minQty": "Warning minimum (cartons)",
      "minQtyHint": "When a chamber holds this much of the item or less, the bell shows a warning. Leave it empty to stop watching the item.",
      "save": "Save",
      "create": "Add the item"
    },
    "shelf": {
      "title": "Shelf life",
      "current": "In force: {{months}} from {{from}}",
      "none": "No shelf life recorded for this item yet.",
      "months": "Shelf life in months",
      "effectiveFrom": "Effective from",
      "reason": "Reason for the change",
      "help": "A shelf-life change never touches a batch that already exists: a new version starts from the date you set, and every batch keeps the months it was made with.",
      "history": "Earlier versions"
    },
    "reasonNeeded": "Give the reason for the shelf-life change.",
    "badCode": "The code takes uppercase letters, digits and a dash only.",
    "badName": "Enter the item name.",
    "badCategory": "Pick a category.",
    "badMonths": "Shelf life is between 1 and 60 months.",
    "badFrom": "Pick a real effective date.",
    "errSummary": "Some fields need fixing",
    "badMin": "The minimum is a whole number, zero or more.",
    "saved": "Saved.",
    "created": "Item {{name}} added.",
    "nothing": "Nothing to save.",
    "showInactive": "Show inactive",
    "where": {
      "title": "Where this item is now",
      "empty": "No stock of this item in any chamber.",
      "chamber": "Chamber",
      "qty": "Quantity",
      "batches": "Batches",
      "nearest": "Nearest expiry"
    },
    "ledger": {
      "title": "This item's movements",
      "empty": "No movements recorded for this item.",
      "date": "Date",
      "type": "Movement",
      "qty": "Quantity",
      "permit": "Permit no.",
      "more": "Show more movements"
    },
    "off": {
      "action": "Deactivate item",
      "restore": "Bring back",
      "title": "Deactivate item",
      "body": "A deactivated item leaves the item list and the chamber contents; its movements and history stay in the reports. An item that still has stock cannot be deactivated.",
      "confirm": "Deactivate item",
      "stopped": "Item deactivated.",
      "restored": "Item is back."
    },
    "sub": {
      "one": "{{count}} item",
      "other": "{{count}} items"
    },
    "months": {
      "one": "{{count}} month",
      "other": "{{count}} months"
    }
  },
  "itemDetail": {
    "back": "Back",
    "moveType": "Movement type",
    "moveTypeAll": "All types",
    "filterBy": "Filter by production date",
    "from": "From",
    "to": "To",
    "clear": "Clear dates",
    "total": "On hand",
    "cartons": "cartons",
    "summary": "{{batches}} batches in {{chambers}} chambers",
    "chambers": "Chambers",
    "chamber": "Chamber",
    "batchesCount": "Batches",
    "batches": "Batches",
    "movements": "Movements",
    "production": "Made",
    "expiry": "Expires",
    "state": "State",
    "qty": "Quantity",
    "date": "Date",
    "type": "Type",
    "paper": "Permit or destination",
    "noChambers": "No stock in any chamber.",
    "noBatches": "No batches in this range.",
    "noMovements": "No movements in this range.",
    "error": "Could not load the item",
    "band": {
      "expired": "Expired",
      "expiredSoon": "Expiring",
      "soon": "Expiring",
      "watch": "Watch",
      "fresh": "Fresh"
    },
    "move": {
      "inflow": "In",
      "outflow": "Out",
      "adjustment": "Adjustment",
      "reversal": "Reversal",
      "opening_count": "Opening count"
    }
  },
  "batches": {
    "noMatch": {
      "title": "No batch matches those filters",
      "body": "Try another item or a wider expiry range, or clear the filters.",
      "clear": "Clear filters"
    },
    "lead": "Every batch in the store, with its production and expiry dates and the chamber it sits in.",
    "title": "Batches",
    "pagerState": "Page {{page}} of {{pages}} · {{total}} batches",
    "sub_one": "{{count}} batch",
    "sub_other": "{{count}} batches",
    "search": "Search",
    "searchPlaceholder": "Item or chamber",
    "allBands": "All freshness states",
    "filterItem": "Item",
    "allItems": "All items",
    "filterExpiry": "Expiry date",
    "clear": "Clear filters",
    "loadMore": "Load more",
    "loadingMore": "Loading…",
    "movementsMore": "More movements",
    "error": "The batches could not be loaded.",
    "empty": {
      "title": "No matching batches",
      "body": "Try another item or another freshness state."
    },
    "pick": "Pick a batch from the list to see its movements.",
    "open": "Open",
    "shelfLife": "Shelf life at creation",
    "movements": "Movements on this batch",
    "movementsEmpty": "No movements on this batch.",
    "movType": "Movement",
    "movDate": "Date",
    "movPermit": "Permit",
    "movNoPermit": "No permit",
    "col": {
      "item": "Item",
      "chamber": "Chamber",
      "produced": "Produced",
      "expires": "Expires",
      "band": "Freshness",
      "qty": "Cartons"
    },
    "sub": {
      "one": "{{count}} batch",
      "other": "{{count}} batches"
    },
    "correct": {
      "open": "Correct the batch",
      "title": "Correct the batch",
      "hint": "The production date or the chamber. The expiry is recomputed from the shelf life in force on the new date, and the movements and the balance do not change: the cartons did not move, only what the label on them says.",
      "reason": "Why it is corrected",
      "reasonHint": "For example: the carton says 40 days",
      "expiryNote": "Changed the date? The expiry date is recomputed on its own from the shelf life.",
      "save": "Save the correction",
      "saved": "Correction saved, with a row in the audit log holding the old value, the new one and the reason.",
      "reasonRequired": "Write the reason, three letters at least.",
      "nothingChanged": "Nothing changed, so there is nothing to save.",
      "exists": "This item already has a batch with that production date in this chamber. Correct that one, or its chamber, instead of making a duplicate.",
      "invalid": "That date is not accepted: either it is in the future, or the item has no shelf life in force on that day."
    }
  },
  "chambers": {
    "lead": "Every chamber, its state and what is in it now. Open one to see its stock and its last movements.",
    "stats": {
      "cartons": "cartons in the chambers",
      "holding": "chambers with stock",
      "alerts": "chambers to look at"
    },
    "door": {
      "cartons": "cartons",
      "items_one": "{{count}} item",
      "items_other": "{{count}} items",
      "noStock": "Nothing in it",
      "allFresh": "All of it is fresh",
      "someClose": "Some of it is close to expiry",
      "someExpired": "Some of it has expired or nearly has",
      "empty": "Empty",
      "ready": "Ready to receive",
      "yours": "Yours"
    },
    "actions": {
      "dispatch": "Dispatch from here",
      "count": "Count this chamber"
    },
    "inside": {
      "title": "What is in it",
      "batches_one": "{{count}} batch",
      "batches_other": "{{count}} batches",
      "daysLeft": "{{days}} days left",
      "expiredDays": "expired {{days}} days ago",
      "produced": "Produced",
      "expires": "Expires",
      "noBatches": "This item has no batches in this chamber."
    },
    "detail": {
      "close": "Back to the chambers"
    },
    "created": "Added the chamber {{name}}",
    "renamed": "Renamed the chamber",
    "stopped": "The chamber is stopped",
    "restored": "The chamber is running again",
    "title": "Chambers",
    "sub_zero": "No chambers yet",
    "none": {
      "title": "No chambers yet",
      "body": "Add the first chamber with the Add chamber button, then add items."
    },
    "sub_one": "{{count}} chamber · {{holding}} holding stock",
    "sub_other": "{{count}} chambers · {{holding}} holding stock",
    "add": "Add chamber",
    "error": "Chambers could not be loaded",
    "pick": "Pick a chamber to see what is inside it",
    "col": {
      "code": "Chamber",
      "name": "Name",
      "items": "Items",
      "cartons": "Cartons",
      "batches": "Batches",
      "freshness": "Freshness",
      "state": "State",
      "item": "Item",
      "nearest": "Nearest expiry",
      "actions": "Actions"
    },
    "state": {
      "active": "Active",
      "stopped": "Stopped"
    },
    "empty": {
      "short": "Empty",
      "body": "This chamber holds nothing right now."
    },
    "form": {
      "code": "Code",
      "name": "Name",
      "save": "Save"
    },
    "movements": "Recent movements",
    "movementsEmpty": "No movements on this chamber.",
    "adjust": {
      "action": "Adjust",
      "batch": "Batch",
      "delta": "Difference in cartons",
      "reason": "Reason",
      "submit": "Record the adjustment",
      "help": "An adjustment corrects one batch balance for a documented reason, and is recorded in the ledger.",
      "missing": "Pick the batch, then give the difference and the reason.",
      "noBatch": "No batch of this item holds stock right now."
    },
    "itemEdit": {
      "action": "Edit item",
      "soon": "Editing an item arrives with the items screen."
    },
    "reverseAction": "Reverse",
    "reverseHelp": "A reversal records the opposite movement and points at the original; it deletes nothing.",
    "reverseReason": "Reason for reversing",
    "reverseSubmit": "Reverse the movement",
    "permit": "Permit {{no}}",
    "noPermit": "No permit",
    "rename": "Rename",
    "stop": {
      "action": "Stop chamber",
      "body": "The chamber stops appearing for dispatch. The stock inside it is not touched."
    },
    "start": {
      "action": "Reactivate",
      "body": "The chamber appears for dispatch again."
    },
    "receive": {
      "open": "Receive goods",
      "pick": "Pick the item that arrived",
      "none": "No items in the warehouse yet. The admin adds them, then you receive them here."
    },
    "addItem": {
      "consequence": "This adds {{cartons}} cartons to the chamber's balance and records a batch produced on {{production}} with an expiry of {{months}} months from production.",
      "consequenceNoShelf": "This adds {{cartons}} cartons to the chamber's balance and records a batch produced on {{production}}, whose expiry comes from the item's shelf life.",
      "alreadyThere": "That batch was already recorded, so nothing was added again. The chamber is open in front of you with the real balance.",
      "open": "Add item",
      "note": "The item is created and its quantity is recorded as a real inbound movement in this chamber, so no stock exists without a movement.",
      "production": "Production date",
      "cartons": "Cartons",
      "submit": "Add item",
      "missing": "Fill in the code, the name, the category and the quantity.",
      "itemOnly": "Item {{code}} was created, but the quantity was not recorded: {{error}}",
      "searchItems": "Search the items",
      "pickItem": "The item",
      "newItem": "A new item (type its details)",
      "existingNote": "The new batch takes its expiry from the item own shelf life, and is recorded as an inbound movement in this chamber.",
      "existingMissing": "Pick the item and enter the quantity.",
      "submitBatch": "Add the batch"
    },
    "sub": {
      "one": "{{count}} chamber · {{holding}} cartons",
      "other": "{{count}} chambers · {{holding}} cartons"
    }
  },
  "viewer": {
    "lead": "The whole store's balance in one table, by item, chamber and expiry.",
    "title": "Stock",
    "cartons": "Cartons in stock",
    "cartonsCol": "Cartons",
    "batches": "Batches",
    "expired": "Expired cartons",
    "empty": "No stock yet",
    "emptyHint": "What the chambers hold appears here, one row per item and batch.",
    "perDay": "Dispatches per day",
    "stock": "Stock",
    "chamber": "Chamber",
    "item": "Item",
    "band": "Freshness",
    "batches2": "Batches",
    "production": "Produced",
    "expiryCol": "Expires",
    "batchRef": "Batch",
    "itemTotal_one": "{{cartons}} cartons · {{count}} batch",
    "itemTotal_other": "{{cartons}} cartons · {{count}} batches"
  },
  "search": {
    "placeholder": "Search a permit number, an item or a batch",
    "results": "Search results",
    "nothing": "Nothing by that name",
    "lines_one": "one line",
    "lines_other": "{{count}} lines",
    "lines_zero": "no lines",
    "chamber": "Chamber",
    "made": "made",
    "expires": "expires",
    "left": "left",
    "batchMeta": "made {{production}} · expires {{expiry}} · {{qty}} left",
    "group": {
      "permits": "Permits",
      "items": "Items",
      "batches": "Batches"
    },
    "direction": {
      "inflow": "In",
      "outflow": "Out",
      "return": "Return",
      "adjustment": "Adjustment",
      "reversal": "Reversal"
    }
  }
}
