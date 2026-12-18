/**
 * The suggested next step for a code, in both languages. A code with no line
 * of its own falls back to the family default.
 */

/**
 * The suggested next step for a code, in both languages. A code with no line of
 * its own falls back to the family default: try again, and if it repeats give
 * the request id to the administrator.
 */
export const NEXT_STEPS: Record<string, { ar: string; en: string }> = {
  NETWORK_FAILED: {
    ar: 'راجع السجل قبل ما تجرّب تاني، عشان مايتسجلش نفس الشيء مرتين.',
    en: 'Check the record before trying again, so the same thing is not saved twice.',
  },
  PG_DUMP_VERSION: {
    ar: 'خلّي pg_dump بنفس إصدار قاعدة البيانات على السيرفر.',
    en: 'Keep pg_dump on the same version as the database.',
  },
  failureUnrecorded: {
    ar: 'جرّب تاني، ولو المشكلة اتكررت ابعت رقم الطلب للمسؤول.',
    en: 'Try again; if it keeps happening, send the request id to the administrator.',
  },
  DB_PERMISSION_DENIED: {
    ar: 'شغّل npm run db:grants على السيرفر وجرّب تاني.',
    en: 'Run npm run db:grants on the server and try again.',
  },
  DB_SCHEMA_OUT_OF_DATE: {
    ar: 'شغّل npm run migrate على السيرفر وجرّب تاني.',
    en: 'Run npm run migrate on the server and try again.',
  },
  RESTORE_CHECK_FAILED: {
    ar: 'بص على سجل السيرفر، فيه سبب فشل تجربة الاسترجاع.',
    en: 'Read the server log; it says why the restore test failed.',
  },
  RESTORE_COPY_INCOMPLETE: {
    ar: 'جرّب نسخة أحدث، ولو اتكرر يبقى النسخ على السيرفر فيه مشكلة.',
    en: 'Try a newer backup; if it repeats, the backup on the server is broken.',
  },
  DISK_LOW: {
    ar: 'فضّي مساحة على قرص السيرفر وجرّب تاني.',
    en: 'Free space on the server disk and try again.',
  },
  RESTORE_NO_CREATEDB: {
    ar: 'ركّب أدوات PostgreSQL كاملة على السيرفر (createdb).',
    en: 'Install the full PostgreSQL tools on the server (createdb).',
  },
  CONFLICT: {
    ar: 'افتح السجل من جديد واختار اسم تاني.',
    en: 'Reload the list and pick another name.',
  },
  VALIDATION_FAILED: {
    ar: 'راجع الخانات اللي فيها خطأ وجرّب تاني.',
    en: 'Fix the fields marked in red and try again.',
  },
  NOT_FOUND: {
    ar: 'حدّث الصفحة، يمكن الحاجة اتشالت أو اتغيّرت.',
    en: 'Refresh the page: the record may have been removed or changed.',
  },
  FORBIDDEN: {
    ar: 'كلّم المسؤول لو محتاج الصلاحية دي.',
    en: 'Ask the administrator if you need this permission.',
  },
  UNAUTHENTICATED: {
    ar: 'سجّل دخول تاني.',
    en: 'Sign in again.',
  },
  INVALID_CREDENTIALS: {
    ar: 'راجع اسم المستخدم وكلمة السر وجرّب تاني.',
    en: 'Check the username and the password and try again.',
  },
  REFRESH_EXPIRED: {
    ar: 'سجّل دخول تاني.',
    en: 'Sign in again.',
  },
  TOKEN_REUSE: {
    ar: 'سجّل دخول تاني، ولو اتكرر كلّم المسؤول.',
    en: 'Sign in again; if it repeats, tell the administrator.',
  },
  ACCOUNT_LOCKED: {
    ar: 'كلّم المسؤول عشان يفتح الحساب أو يغيّر كلمة السر.',
    en: 'Ask the administrator to unlock the account or reset the password.',
  },
  WEAK_PASSWORD: {
    ar: 'اختار كلمة سر أطول وفيها حروف وأرقام.',
    en: 'Choose a longer password with letters and numbers.',
  },
  PASSWORD_CHANGE_REQUIRED: {
    ar: 'غيّر كلمة السر من الشاشة اللي فتحت.',
    en: 'Change the password on the screen that opened.',
  },
  USERNAME_TAKEN: {
    ar: 'اختار اسم مستخدم تاني.',
    en: 'Choose another username.',
  },
  LAST_ADMIN: {
    ar: 'خلّي مسؤول تاني قبل ما تشيل ده.',
    en: 'Make another administrator before removing this one.',
  },
  WAREHOUSE_NOT_ASSIGNED: {
    ar: 'كلّم المسؤول يخصصلك العنبر.',
    en: 'Ask the administrator to assign this chamber to you.',
  },
  WAREHOUSE_CODE_TAKEN: {
    ar: 'اختار كود تاني للعنبر.',
    en: 'Choose another code for the chamber.',
  },
  WAREHOUSE_UNKNOWN: {
    ar: 'حدّث قايمة العنابر واختار عنبر موجود.',
    en: 'Refresh the chamber list and pick one that exists.',
  },
  ITEM_CODE_TAKEN: {
    ar: 'اختار كود تاني للصنف.',
    en: 'Choose another code for the item.',
  },
  ITEM_HAS_STOCK: {
    ar: 'صفّر رصيد الصنف الأول، وبعدين شيله.',
    en: 'Bring the item to zero first, then remove it.',
  },
  ITEM_UNKNOWN: {
    ar: 'حدّث قايمة الأصناف واختار صنف موجود.',
    en: 'Refresh the item list and pick one that exists.',
  },
  ALREADY_DECIDED: {
    ar: 'حدّث قايمة الموافقات، الطلب ده اتحسم.',
    en: 'Refresh the approvals: this request has already been decided.',
  },
  ALREADY_REVERSED: {
    ar: 'افتح سجل الحركات، الحركة دي اتعكست.',
    en: 'Open the movement log: this movement has already been reversed.',
  },
  PERMIT_MISSING: {
    ar: 'راجع رقم الإذن وجرّب تاني.',
    en: 'Check the permit number and try again.',
  },
  PERMIT_DUPLICATE: {
    ar: 'افتح الإذن المسجل بنفس الرقم، أو اكتب رقم تاني.',
    en: 'Open the permit already recorded with that number, or type another.',
  },
  PERMIT_AMBIGUOUS: {
    ar: 'اكتب رقم الإذن كامل عشان يتحدد.',
    en: 'Type the full permit number so it can be identified.',
  },
  PERMIT_NOT_APPROVED: {
    ar: 'استنى موافقة المسؤول الأول.',
    en: 'Wait for the administrator to approve it first.',
  },
  PERMIT_NOT_DRAFT: {
    ar: 'الإذن ده مقفول، اعمله إذن جديد.',
    en: 'This permit is closed; start a new one.',
  },
  PERMIT_NOT_OPEN: {
    ar: 'الإذن ده مقفول، اعمله إذن جديد.',
    en: 'This permit is closed; start a new one.',
  },
  PERMIT_NEEDS_DIRECTION: {
    ar: 'حدّد الإذن وارد ولا صادر.',
    en: 'Say whether the permit brings stock in or takes it out.',
  },
  QTY_MISSING: {
    ar: 'اكتب الكمية.',
    en: 'Type the quantity.',
  },
  QTY_ZERO: {
    ar: 'الكمية لازم تكون أكبر من صفر.',
    en: 'The quantity has to be more than zero.',
  },
  QTY_NEGATIVE: {
    ar: 'الكمية لازم تكون بالموجب.',
    en: 'The quantity has to be positive.',
  },
  QTY_FRACTIONAL: {
    ar: 'الكمية بثلاث خانات عشرية على الأكثر.',
    en: 'Three decimal places at most.',
  },
  BATCH_MISSING: {
    ar: 'حدّث الشاشة واختار دفعة موجودة.',
    en: 'Refresh the screen and pick a batch that exists.',
  },
  BATCH_EXISTS: {
    ar: 'اختار تاريخ إنتاج تاني لنفس العنبر.',
    en: 'Pick another production date for the same chamber.',
  },
  BATCH_EXPIRED: {
    ar: 'اختار دفعة صلاحيتها لسه سارية، أو اكتب سبب الصرف.',
    en: 'Pick a batch that has not expired, or write why it is leaving.',
  },
  BATCH_CHANGED: {
    ar: 'حدّث الشاشة واختار الدفعة تاني.',
    en: 'Refresh the screen and pick the batch again.',
  },
  BACKUP_RUNNING: {
    ar: 'استنى النسخة الحالية تخلص.',
    en: 'Wait for the current backup to finish.',
  },
  BACKUP_NOT_READY: {
    ar: 'استنى النسخة تخلص وجرّب تاني.',
    en: 'Wait for the backup to finish and try again.',
  },
  NO_BACKUP: {
    ar: 'اعمل نسخة احتياطية الأول.',
    en: 'Take a backup first.',
  },
  TOOL_MISSING: {
    ar: 'اتأكد إن أدوات PostgreSQL متسطّبة على السيرفر.',
    en: 'Check that the PostgreSQL tools are installed on the server.',
  },
  PDF_NO_BROWSER: {
    ar: 'اتأكد إن Chrome أو Edge متسطّب على السيرفر.',
    en: 'Check that Chrome or Edge is installed on the server.',
  },
  PDF_RENDER_FAILED: {
    ar: 'جرّب الطباعة تاني، ولو اتكرر كلّم المسؤول.',
    en: 'Try printing again; if it repeats, tell the administrator.',
  },
  DB_UNAVAILABLE: {
    ar: 'استنى شوية وجرّب تاني، ولو استمر كلّم مسؤول السيرفر.',
    en: 'Wait a moment and try again; if it continues, tell whoever runs the server.',
  },
  RETRY_LATER: {
    ar: 'استنى شوية وجرّب تاني.',
    en: 'Wait a moment and try again.',
  },
  PAYLOAD_TOO_LARGE: {
    ar: 'اختار ملف أصغر.',
    en: 'Choose a smaller file.',
  },
  UNSUPPORTED_MEDIA_TYPE: {
    ar: 'اختار ملف Excel أو CSV.',
    en: 'Choose an Excel or CSV file.',
  },
  INTERNAL: {
    ar: 'جرّب تاني، ولو اتكرر ابعت رقم الطلب للمسؤول.',
    en: 'Try again; if it keeps happening, send the request id to the administrator.',
  },
  BAD_REQUEST: {
    ar: 'حدّث الصفحة وجرّب تاني.',
    en: 'Refresh the page and try again.',
  },
  IMPORT_ALREADY_COMMITTED: {
    ar: 'الاستيراد ده اتنفذ بالفعل.',
    en: 'This import has already run.',
  },
  IMPORT_ALREADY_UNDONE: {
    ar: 'الاستيراد ده اترجع بالفعل.',
    en: 'This import has already been undone.',
  },
  IMPORT_NOT_COMMITTED: {
    ar: 'كمّل الاستيراد الأول.',
    en: 'Finish the import first.',
  },
  IMPORT_NOT_LATEST: {
    ar: 'ده مش آخر استيراد، اختار آخر واحد.',
    en: 'That is not the latest import; pick the newest one.',
  },
  IMPORT_HAS_DATA: {
    ar: 'امسح البيانات الأول، أو اشتغل على قاعدة فاضية.',
    en: 'Wipe the data first, or work on an empty database.',
  },
  IMPORT_ROWS_REJECTED: {
    ar: 'راجع السطور المرفوضة في الملف، صلّحها وجرّب تاني.',
    en: 'Read the rejected rows in the file, fix them, and try again.',
  },
  IMPORT_TOKEN_EXPIRED: {
    ar: 'اختار الملف تاني وارفع من جديد.',
    en: 'Choose the file again and upload it.',
  },
  SHEET_NOT_RECOGNISED: {
    ar: 'اتأكد إن الملف هو شيت المخزن نفسه.',
    en: 'Check that the file is the store workbook itself.',
  },
  DATE_INVALID: {
    ar: 'اختار تاريخ صحيح.',
    en: 'Pick a real date.',
  },
  DATE_MISSING: {
    ar: 'اختار التاريخ.',
    en: 'Pick the date.',
  },
  DATE_AMBIGUOUS: {
    ar: 'اكتب التاريخ بصيغة يوم-شهر-سنة.',
    en: 'Write the date as day-month-year.',
  },
  EXPIRY_MISMATCH: {
    ar: 'راجع تواريخ الإنتاج والصلاحية للدفعة.',
    en: 'Check the batch production and expiry dates.',
  },
  SHELF_LIFE_MISSING: {
    ar: 'اكتب مدة الصلاحية بالأشهر.',
    en: 'Type the shelf life in months.',
  },
  SHELF_LIFE_OVERLAP: {
    ar: 'فيه صنف بنفس الكود وبنفس مدة الصلاحية، راجع الأصناف.',
    en: 'An item with this code and this shelf life exists; check the items.',
  },
  COUNT_ALREADY_OPEN: {
    ar: 'اقفل الجرد المفتوح الأول.',
    en: 'Close the open count first.',
  },
  COUNT_CLOSED: {
    ar: 'الجرد ده مقفول، ابدأ جرد جديد.',
    en: 'This count is closed; start a new one.',
  },
  COUNT_STALE: {
    ar: 'اضغط تحديث الجرد وبعدين احفظ.',
    en: 'Press refresh on the count, then save.',
  },
  STOREKEEPER_UNKNOWN: {
    ar: 'أضف أمين المخزن ده في المستخدمين وبعدين ارفع تاني.',
    en: 'Add this storekeeper under users, then upload again.',
  },
  STOREKEEPER_UNMAPPED: {
    ar: 'اربط أمين المخزن باسم مستخدم وبعدين ارفع تاني.',
    en: 'Map the storekeeper to a username, then upload again.',
  },
  LINE_ALREADY_MOVED: {
    ar: 'حدّث الإذن، فيه سطر اتحرك بالفعل.',
    en: 'Refresh the permit: one of its lines has already moved.',
  },
  LINE_DIRECTION_MISMATCH: {
    ar: 'راجع اتجاه السطور، لازم يبقوا كلهم وارد أو كلهم صادر.',
    en: 'Every line has to go the same way, all in or all out.',
  },
  PRODUCTION_AFTER_MOVEMENT: {
    ar: 'تاريخ الإنتاج لازم يكون قبل تاريخ الحركة.',
    en: 'The production date has to be before the movement date.',
  },
  PRODUCTION_DATE_MISSING: {
    ar: 'اكتب تاريخ الإنتاج.',
    en: 'Type the production date.',
  },
  DUPLICATE_MOVEMENT_ROW: {
    ar: 'شيل السطر المكرر من الشيت وجرّب تاني.',
    en: 'Remove the duplicated row from the sheet and try again.',
  },
  IMPORT_ITEM_MISSING: {
    ar: 'أضف الأصناف الناقصة وبعدين ارفع الملف تاني.',
    en: 'Add the missing items, then upload the file again.',
  },
  IMPORT_CHAMBER_UNKNOWN: {
    ar: 'أضف العنابر الناقصة وبعدين ارفع الملف تاني.',
    en: 'Add the missing chambers, then upload the file again.',
  },
  RATE_LIMITED: {
    ar: 'استنى دقيقة وجرّب تاني، ومتكررش الضغط على الزرار.',
    en: 'Wait a minute and try again, and do not keep pressing the button.',
  },
}
