/**
 * English strings for shell: app, nav, navGroup, shell, status, offline, pager, common, idleLock, sessions, account, login, forcePw.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const enShell: Record<string, unknown> = {
  "app": {
    "name": "Al-Islamiya 1",
    "subtitle": "Chamber dispatch",
    "short": "Al-Islamiya 1"
  },
  "nav": {
    "dispatch": "Dispatch",
    "outbox": "Dispatched, not delivered",
    "approvalsShort": "Permits",
    "approvals": "Permits waiting",
    "queue": "Permits waiting",
    "reports": "Reports",
    "audit": "Activity log",
    "viewer": "Stock",
    "stock": "Stock",
    "admin": "Administration",
    "receive": "Receive",
    "chambers": "Chambers",
    "movements": "Movements and adjustments",
    "overview": "Overview",
    "users": "Users and permissions",
    "settings": "Settings",
    "counts": "Stock count",
    "backups": "Backups",
    "items": "Items",
    "permits": "Permits",
    "batches": "Batches",
    "import": "Import",
    "destinations": "Customers and destinations",
    "home": "Home",
    "forbiddenTitle": "This screen is not open to your account",
    "forbiddenBody": "Your role does not open this screen. Go back to Home, or ask the admin if you need it.",
    "unsaved": "There are unsaved changes. Leave this screen?",
    "leaveApp": "Leave the app?",
    "confirmLeaveTitle": "Leave screen?",
    "leaveAction": "Leave",
    "gallery": "Component gallery"
  },
  "navGroup": {
    "today": "Today",
    "stock": "Stock",
    "papers": "Papers and movements",
    "office": "Reports and administration"
  },
  "shell": {
    "skipToContent": "Skip to content",
    "signedInAs": "Signed in: {{name}}",
    "chamber": "Your chamber: {{names}}",
    "noChamber": "No chamber assigned to you yet",
    "printCountSheet": "Print the {{chamber}} count sheet",
    "role": {
      "admin": "Admin",
      "storekeeper": "Storekeeper",
      "viewer": "Viewer"
    },
    "logout": "Log out",
    "demo": "Sample data",
    "skin": {
      "switch": "Switch theme"
    },
    "more": "More",
    "userHead": "My account",
    "updateReady": "A newer version of the app is ready.",
    "updateNow": "Refresh now"
  },
  "status": {
    "online": "Online",
    "offline": "No network",
    "queued": "{{count}} queued",
    "failed": "{{count}} not recorded",
    "openOutbox": "Open the queue"
  },
  "offline": {
    "waiting_one": "You are offline, 1 dispatch is waiting",
    "waiting_other": "You are offline, {{count}} dispatches are waiting",
    "nothingWaiting": "You are offline, nothing is waiting",
    "lastSync": "Last sync: {{time}}",
    "neverSynced": "This device has not synced yet",
    "openOutbox": "Open the queue"
  },
  "pager": {
    "label": "Pages",
    "prev": "Previous",
    "next": "Next"
  },
  "common": {
    "errorServer": "The server's reply could not be read.",
    "pickDate": "Pick from a calendar",
    "badDate": "Write the date as day-month-year",
    "negativeQty": "negative",
    "negativeQtyHint": "This balance is below zero: more left the chamber than it held. Correct it with an adjustment or a zeroing.",
    "cancel": "Cancel",
    "confirm": "Confirm",
    "save": "Save",
    "close": "Close",
    "retry": "Try again",
    "loading": "Loading…",
    "copy": "Copy",
    "copied": "Copied",
    "optional": "optional",
    "showPassword": "Show password",
    "hidePassword": "Hide password",
    "details": "Details",
    "densityLabel": "Table density",
    "densityComfortable": "Comfortable",
    "densityCompact": "Compact",
    "exportCsv": "Export CSV"
  },
  "idleLock": {
    "title": "Screen locked",
    "sub": "The screen was locked because it sat unused. Enter your password to carry on where you stopped. What you typed is still there.",
    "password": "Password",
    "unlock": "Unlock",
    "busy": "Checking…",
    "logout": "Log out",
    "wrong": "The password is not right.",
    "tooMany": "Too many attempts. Wait a little.",
    "network": "The request did not arrive. Check the network."
  },
  "sessions": {
    "title": "Devices and sessions",
    "sub": "Everywhere this account is signed in. Ending a session stops it from renewing; whoever holds it is signed out when their current session runs out.",
    "loading": "Loading…",
    "empty": "No other sessions.",
    "failed": "Could not load the sessions. Try again.",
    "current": "This device",
    "unknownDevice": "Unknown device",
    "started": "Started",
    "lastUsed": "Last used",
    "end": "End session",
    "ending": "Ending…"
  },
  "account": {
    "link": "Change password",
    "title": "Password",
    "sub": "Change your password. Your other signed-in devices are signed out; this one stays signed in.",
    "current": "Current password",
    "next": "New password",
    "confirm": "Type the new password again",
    "submit": "Save password",
    "busy": "Saving…",
    "done": "Password changed. Your other devices were signed out and you are still signed in.",
    "mismatch": "The two new passwords do not match.",
    "wrongCurrent": "The current password is not right.",
    "weak": "The new password does not meet the rules listed.",
    "network": "The request did not arrive. Check the network and try again.",
    "tooMany": "Too many attempts. Wait a little and try again."
  },
  "login": {
    "title": "Sign in",
    "sub": "The username and password the admin gave you.",
    "username": "Username",
    "password": "Password",
    "submit": "Sign in",
    "busy": "Signing in…",
    "errorTitle": "Could not sign in",
    "invalid": "That username or password is not right.",
    "locked": "The account is locked for a while after failed attempts. Try again in fifteen minutes.",
    "lockedTitle": "The account is locked for a while",
    "lockedUntil": "The account is locked until {{time}}.",
    "lockedAttempts": "After {{count}} failed sign-in attempts.",
    "lockedHelp": "Wait until then and try again, or ask the administrator to reset the password.",
    "network": "The request did not arrive. Check the network and try again.",
    "server": "The server received the request and failed on it. Try again, and if it keeps happening send the request id to the admin."
  },
  "forcePw": {
    "title": "Choose a new password",
    "sub": "This is a temporary password. Choose your own before you continue.",
    "current": "Current (temporary) password",
    "next": "New password",
    "confirm": "Type the new password again",
    "rulesTitle": "The password must be",
    "ruleLength": "at least ten characters",
    "ruleUsername": "different from the username",
    "ruleCommon": "not a common password",
    "ruleSame": "different from the temporary password",
    "submit": "Save and continue",
    "busy": "Saving…",
    "cancel": "Back to sign in",
    "errorTitle": "The password was not saved",
    "mismatch": "The two new passwords do not match.",
    "wrongCurrent": "The current password is not right.",
    "weak": "The new password does not meet the rules above.",
    "network": "The request did not arrive. Check the network and try again.",
    "done": "Password changed. Sign in with the new password."
  },
  "palette": {
    "title": "Quick search",
    "open": "Quick search",
    "placeholder": "A screen, a permit number, an item",
    "screens": "Screens",
    "records": "Opened lately",
    "results": "Search results",
    "screen": "screen",
    "record": "record",
    "result": "result",
    "empty": "Nothing by that name",
    "foot": "Enter opens · arrows move · Esc closes",
    "recent": "Recent"
  },
  "shortcuts": {
    "title": "Keyboard shortcuts",
    "palette": "Opens the quick search",
    "help": "Opens this list",
    "move": "Moves between results",
    "choose": "Opens the highlighted one",
    "escape": "Closes the window",
    "close": "Close"
  },
  "columns": {
    "open": "Columns"
  }
}
