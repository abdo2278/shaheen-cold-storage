/**
 * English strings for people: users, destinations, categoryAdd, bandValue.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const enPeople: Record<string, unknown> = {
  "users": {
    "lead": "Every account, its role, the chambers it holds, and its temporary password.",
    "title": "Users and permissions",
    "pagerState": "Page {{page}} of {{pages}} · {{total}} accounts",
    "sub_one": "{{count}} account",
    "sub_other": "{{count}} accounts",
    "subZero": "No accounts yet",
    "search": "Search by name or username",
    "filterAll": "All roles",
    "add": "Add user",
    "col": {
      "user": "User",
      "role": "Role",
      "chambers": "Chambers",
      "status": "Status",
      "activity": "Last activity",
      "actions": "Actions"
    },
    "active": "Active",
    "inactive": "Deactivated",
    "lockedUntil": "Locked until {{time}}",
    "allChambers": "All chambers",
    "never": "Never signed in",
    "edit": "Edit",
    "reset": "Password",
    "created": "Created the account {{name}}",
    "saved": "Saved {{name}}",
    "resetDone": "Set a new password for {{name}}",
    "stopped": "Deactivated {{name}}",
    "restored": "Reactivated {{name}}",
    "deactivate": "Deactivate",
    "reactivate": "Reactivate",
    "selectHint": "Pick a user to see their details.",
    "empty": "No matching users",
    "emptyHint": "Change the search, or add an account.",
    "error": "Could not load the users",
    "form": {
      "addTitle": "New user",
      "editTitle": "Edit user",
      "fullName": "Full name",
      "username": "Username",
      "usernameHint": "Lowercase letters, digits, dot and dash, 3 to 40 characters",
      "role": "Role",
      "chambers": "Allowed chambers",
      "chambersHint": "Chambers apply to a storekeeper only; an admin and a viewer see every chamber.",
      "create": "Create the account",
      "save": "Save changes",
      "errFullName": "Enter the full name.",
      "errUsername": "The username needs at least three characters: lowercase letters and digits.",
      "errSummary": "Some fields need fixing"
    },
    "resetDialog": {
      "title": "New password for {{username}}",
      "body": "Every session it has open ends now, and it will be asked to choose its own on the next sign-in.",
      "how": "How should the password be set?",
      "generate": "Generate one",
      "typed": "I will type it",
      "password": "The password you will hand over",
      "hint": "At least ten characters, not the username, not one of the common ones.",
      "confirm": "Set the password"
    },
    "temp": {
      "title": "Temporary password",
      "body": "Shown once. Hand it over and ask them to change it on first sign-in.",
      "dismiss": "Done, hide it"
    },
    "off": {
      "title": "Deactivate the account",
      "body": "Access ends at once and the sessions are revoked. The reason goes to the audit log.",
      "reason": "Reason",
      "confirm": "Deactivate"
    },
    "activity": {
      "title": "Activity",
      "movements": "Recorded movements",
      "approvals": "Approval decisions",
      "lastLogin": "Last sign-in"
    },
    "matrix": {
      "title": "Roles and permissions",
      "intro": "Permissions are a fixed matrix in the code. They are not switched on per user.",
      "note": "There is no per-user permission toggle. To change what someone can do, change their role or deactivate the account.",
      "admin": "Everything: chambers and items, permits, approvals, users, settings, the import and the backup.",
      "storekeeper": "Records dispatch permits and sees only the chambers assigned to them, and exports those. Cannot see other chambers, approve or reject.",
      "viewer": "Reads every chamber and exports, changes nothing."
    },
    "noChambers": "No chamber assigned",
    "sub": {
      "one": "{{count}} user",
      "other": "{{count}} users"
    }
  },
  "destinations": {
    "lead": "The customers and places goods are dispatched to, so a report can say where they went.",
    "title": "Destinations",
    "sub": "{{count}} destination(s)",
    "addTitle": "Add a destination",
    "addHint": "A destination is where the goods went: a customer, a shop, a branch.",
    "nameAr": "Name in Arabic",
    "nameEn": "Name in English",
    "nameArHint": "For example: Mohamed Abdelrahman",
    "nameEnHint": "Optional; it prints on the English paper",
    "add": "Add",
    "added": "{{name}} was added",
    "saved": "The name was changed",
    "rename": "Rename",
    "save": "Save",
    "retire": "Retire",
    "restore": "Bring back",
    "retired": "{{name}} is retired and no longer offered on the forms",
    "restored": "{{name}} is back on the list",
    "active": "In use",
    "inactive": "Retired",
    "used": "Movements",
    "state": "State",
    "empty": "No destinations yet",
    "emptyHint": "Add the first one above. What is recorded here is what the dispatch, the permit and the reports offer.",
    "error": "The destinations did not load",
    "retireHint": "A retired destination stays on the reports it is already in. Retiring only takes it off the forms."
  },
  "categoryAdd": {
    "label": "New category",
    "placeholder": "For example: Poultry",
    "action": "Add category",
    "none": "No categories yet. Add the first one below."
  },
  "bandValue": {
    "green": "Fresh",
    "ok": "Fresh",
    "yellow": "Near expiry",
    "orange": "Near expiry",
    "red": "Near expiry",
    "expired": "Expired"
  }
}
