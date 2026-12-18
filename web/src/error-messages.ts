/**
 * What a screen says when the server refuses, in the reader's language.
 *
 * The server writes its messages in English because they also go to the log and
 * to whoever runs the database. A storekeeper reads Arabic, so the code is what
 * the screen speaks from, never the sentence that arrived: `describeError` turns
 * any failure into one short sentence and one suggested next step, and an
 * unknown code becomes a generic sentence with the request id underneath, which
 * is the one thing that lets the office find the entry in the log.
 *
 * This file owns the error vocabulary. `i18n.ts` spreads both objects into its
 * `errors` namespace, so `t('errors.PERMIT_DUPLICATE')` and `describeError` say
 * the same thing, and there is one place to add a code.
 */

/** Every code the API can answer with, as the screens know it. */
export const ERROR_CODES = [
  'NETWORK_FAILED',
  'PG_DUMP_VERSION',
  'failureUnrecorded',
  'DB_PERMISSION_DENIED',
  'DB_SCHEMA_OUT_OF_DATE',
  'RESTORE_CHECK_FAILED',
  'RESTORE_COPY_INCOMPLETE',
  'DISK_LOW',
  'RESTORE_NO_CREATEDB',
  'CONFLICT',
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'FORBIDDEN',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'REFRESH_EXPIRED',
  'TOKEN_REUSE',
  'ACCOUNT_LOCKED',
  'WEAK_PASSWORD',
  'PASSWORD_CHANGE_REQUIRED',
  'USERNAME_TAKEN',
  'LAST_ADMIN',
  'WAREHOUSE_NOT_ASSIGNED',
  'WAREHOUSE_CODE_TAKEN',
  'WAREHOUSE_UNKNOWN',
  'ITEM_CODE_TAKEN',
  'ITEM_HAS_STOCK',
  'ITEM_UNKNOWN',
  'ALREADY_DECIDED',
  'ALREADY_REVERSED',
  'PERMIT_MISSING',
  'PERMIT_DUPLICATE',
  'PERMIT_AMBIGUOUS',
  'PERMIT_NOT_APPROVED',
  'PERMIT_NOT_DRAFT',
  'PERMIT_NOT_OPEN',
  'PERMIT_NEEDS_DIRECTION',
  'QTY_MISSING',
  'QTY_ZERO',
  'QTY_NEGATIVE',
  'QTY_FRACTIONAL',
  'BATCH_MISSING',
  'BATCH_EXISTS',
  'BATCH_EXPIRED',
  'BATCH_CHANGED',
  'BACKUP_RUNNING',
  'BACKUP_NOT_READY',
  'NO_BACKUP',
  'TOOL_MISSING',
  'PDF_NO_BROWSER',
  'PDF_RENDER_FAILED',
  'DB_UNAVAILABLE',
  'RETRY_LATER',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'INTERNAL',
  'BAD_REQUEST',
  'IMPORT_ALREADY_COMMITTED',
  'IMPORT_ALREADY_UNDONE',
  'IMPORT_NOT_COMMITTED',
  'IMPORT_NOT_LATEST',
  'IMPORT_HAS_DATA',
  'IMPORT_ROWS_REJECTED',
  'IMPORT_TOKEN_EXPIRED',
  'SHEET_NOT_RECOGNISED',
  'DATE_INVALID',
  'DATE_MISSING',
  'DATE_AMBIGUOUS',
  'EXPIRY_MISMATCH',
  'SHELF_LIFE_MISSING',
  'SHELF_LIFE_OVERLAP',
  'COUNT_ALREADY_OPEN',
  'COUNT_CLOSED',
  'COUNT_STALE',
  'STOREKEEPER_UNKNOWN',
  'STOREKEEPER_UNMAPPED',
  'LINE_ALREADY_MOVED',
  'LINE_DIRECTION_MISMATCH',
  'PRODUCTION_AFTER_MOVEMENT',
  'PRODUCTION_DATE_MISSING',
  'DUPLICATE_MOVEMENT_ROW',
  'IMPORT_ITEM_MISSING',
  'IMPORT_CHAMBER_UNKNOWN',
  'RATE_LIMITED',
]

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

/** The generic sentence an unknown code gets: no server words, and the id. */
export const GENERIC = {
  ar: 'حصل خطأ غير متوقع. جرّب تاني، ولو اتكرر ابعت رقم الطلب للمسؤول.',
  en: 'Something went wrong. Try again; if it keeps happening, send the request id to the administrator.',
}

export type ErrorLang = 'ar' | 'en'

/** The sentences, one per code, spread into i18n under `errors`. */
export const AR_ERRORS: Record<string, string> = {
    unknown: 'حصل خطأ غير متوقع ({{code}})، جرّب تاني.',
    RATE_LIMITED: 'محاولات كتير في وقت قصير. استنى دقيقة وجرّب تاني.',
    NETWORK_FAILED: 'الاتصال بالسيرفر انقطع قبل ما يوصل الرد، فمش معروف إذا كانت العملية اتسجلت ولا لأ. راجع السجل (الحركات أو القائمة اللي فيها السطر) قبل ما تجرّب تاني، عشان مايتسجلش نفس الشيء مرتين.',
    PG_DUMP_VERSION: 'برنامج النسخ على السيرفر (pg_dump) إصداره مختلف عن إصدار قاعدة البيانات، فالنسخة مش هتترجع. لازم pg_dump يبقى بنفس إصدار قاعدة البيانات.',
    failureUnrecorded: 'المحاولة دي فشلت، والتفاصيل في السجل.',
    DB_PERMISSION_DENIED: 'السيرفر مش مسموح له بالكتابة في الجدول المطلوب. شغّل npm run db:grants على السيرفر وجرّب تاني.',
    DB_SCHEMA_OUT_OF_DATE: 'جداول جديدة مش موجودة على قاعدة البيانات. شغّل npm run migrate على السيرفر وجرّب تاني.',
    RESTORE_CHECK_FAILED: 'تجربة الاسترجاع ما كملتش. السبب مكتوب في السجل على السيرفر.',
    RESTORE_COPY_INCOMPLETE: 'النسخة نفسها ناقصة أو مش مقروءة، فمش ممكن نتأكد إنها هترجع. جرّب نسخة أحدث، ولو نفس الحكاية اتكررت يبقى النسخ على السيرفر فيه مشكلة.',
    DISK_LOW: 'المساحة على القرص قرّبت تخلص، فمافيش مكان للنسخة.',
    RESTORE_NO_CREATEDB: 'أداة إنشاء قاعدة البيانات (createdb) مش موجودة على السيرفر، فتجرِبة الاسترجاع مش هتشتغل.',
    CONFLICT: 'فيه حاجة بنفس الاسم موجودة بالفعل.',
    VALIDATION_FAILED: 'فيه خانة ناقصة أو قيمتها غلط. راجعها وجرّب تاني.',
    NOT_FOUND: 'الحاجة اللي بتطلبها مش موجودة.',
    FORBIDDEN: 'الحاجة دي مش متاحة لدورك.',
    UNAUTHENTICATED: 'لازم تسجّل دخول تاني.',
    INVALID_CREDENTIALS: 'اسم المستخدم أو كلمة السر غلط.',
    REFRESH_EXPIRED: 'الجلسة انتهت، سجّل دخول تاني.',
    TOKEN_REUSE: 'الجلسة دي اتقفلت لأسباب أمنية، سجّل دخول تاني.',
    ACCOUNT_LOCKED: 'الحساب مقفول. كلّم المسؤول.',
    WEAK_PASSWORD: 'كلمة السر ضعيفة. اختار واحدة أطول وفيها حروف وأرقام.',
    PASSWORD_CHANGE_REQUIRED: 'لازم تغيّر كلمة السر الأول.',
    USERNAME_TAKEN: 'اسم المستخدم ده محجوز، اختار غيره.',
    LAST_ADMIN: 'ماينفعش تشيل آخر مسؤول في النظام.',
    WAREHOUSE_NOT_ASSIGNED: 'العنبر ده مش متخصص لك.',
    WAREHOUSE_CODE_TAKEN: 'كود العنبر ده مستخدم بالفعل.',
    WAREHOUSE_UNKNOWN: 'العنبر مش معروف في السجل.',
    ITEM_CODE_TAKEN: 'كود الصنف ده مستخدم بالفعل.',
    ITEM_HAS_STOCK: 'الصنف ده عليه رصيد، ماينفعش يتشال.',
    ITEM_UNKNOWN: 'الصنف مش معروف في السجل.',
    ALREADY_DECIDED: 'الطلب ده اتحسم قبل كده.',
    ALREADY_REVERSED: 'الحركة دي اتعكست قبل كده.',
    PERMIT_MISSING: 'الإذن مش موجود.',
    PERMIT_DUPLICATE: 'الإذن ده متسجل قبل كده.',
    PERMIT_AMBIGUOUS: 'فيه أكتر من إذن بنفس الرقم، حدّد المقصود.',
    PERMIT_NOT_APPROVED: 'الإذن لسه مااتوافقش عليه.',
    PERMIT_NOT_DRAFT: 'الإذن مش مسودة، ماينفعش يتعدّل.',
    PERMIT_NOT_OPEN: 'الإذن ده مقفول.',
    PERMIT_NEEDS_DIRECTION: 'حدّد الإذن وارد ولا صادر.',
    QTY_MISSING: 'الكمية ناقصة.',
    QTY_ZERO: 'الكمية لازم تكون أكبر من صفر.',
    QTY_NEGATIVE: 'الكمية بالسالب مش مسموحة.',
    QTY_FRACTIONAL: 'الكمية بالكراتين لازم تكون رقم صحيح.',
    BATCH_MISSING: 'الدفعة مش موجودة.',
    BATCH_EXISTS: 'الدفعة دي متسجلة قبل كده.',
    BATCH_EXPIRED: 'الدفعة دي منتهية الصلاحية.',
    BATCH_CHANGED: 'الدفعة اتغيرت وانت بتشتغل. افتح الشاشة تاني.',
    BACKUP_RUNNING: 'فيه نسخة احتياطية بتتكتب دلوقتي، استنى لما تخلص.',
    BACKUP_NOT_READY: 'النسخة الاحتياطية لسه مااستعدتش.',
    NO_BACKUP: 'مفيش نسخة احتياطية متاحة.',
    TOOL_MISSING: 'برنامج مطلوب مش موجود على الجهاز.',
    PDF_NO_BROWSER: 'مفيش متصفح على السيرفر يرسم الـ PDF.',
    PDF_RENDER_FAILED: 'الـ PDF ماطلعش، جرّب تاني.',
    DB_UNAVAILABLE: 'قاعدة البيانات مش متاحة دلوقتي، جرّب تاني.',
    RETRY_LATER: 'الخدمة مشغولة دلوقتي، جرّب بعد شوية.',
    PAYLOAD_TOO_LARGE: 'الملف أكبر من المسموح.',
    UNSUPPORTED_MEDIA_TYPE: 'نوع الملف مش مدعوم.',
    INTERNAL: 'حصل خطأ في السيرفر، جرّب تاني.',
    BAD_REQUEST: 'الطلب مش مظبوط.',
    IMPORT_ALREADY_COMMITTED: 'الاستيراد ده اتعمل قبل كده.',
    IMPORT_ALREADY_UNDONE: 'الاستيراد ده اترجع قبل كده.',
    IMPORT_NOT_COMMITTED: 'الاستيراد لسه ماتعملهوش.',
    IMPORT_NOT_LATEST: 'فيه استيراد أحدث من ده.',
    IMPORT_HAS_DATA: 'فيه بيانات متسجلة، ماينفعش تتم العمليه.',
    IMPORT_ROWS_REJECTED: 'فيه سطور مرفوضة في الملف، صلّحها الأول.',
    IMPORT_TOKEN_EXPIRED: 'المراجعة انتهت صلاحيتها، ارفع الملف تاني.',
    SHEET_NOT_RECOGNISED: 'الملف مش متعرف عليه كشيت مخزن.',
    DATE_INVALID: 'التاريخ غلط.',
    DATE_MISSING: 'التاريخ ناقص.',
    DATE_AMBIGUOUS: 'التاريخ مش واضح، حدّده.',
    EXPIRY_MISMATCH: 'الصلاحية مش متوافقة مع الدفعة.',
    SHELF_LIFE_MISSING: 'مدة الصلاحية للصنف مش متسجلة.',
    SHELF_LIFE_OVERLAP: 'فترات الصلاحية متداخلة.',
    COUNT_ALREADY_OPEN: 'فيه جرد مفتوح بالفعل.',
    COUNT_CLOSED: 'الجرد ده مقفول.',
    COUNT_STALE: 'الجرد ده قديم، اعمل جرد جديد.',
    STOREKEEPER_UNKNOWN: 'أمين المخزن مش معروف.',
    STOREKEEPER_UNMAPPED: 'اسم أمين المخزن في الملف مش مربوط بحساب.',
    LINE_ALREADY_MOVED: 'السطر ده اتحرك قبل كده.',
    LINE_DIRECTION_MISMATCH: 'اتجاه السطر مش متوافق مع الإذن.',
    PRODUCTION_AFTER_MOVEMENT: 'تاريخ الإنتاج بعد الحركة.',
    PRODUCTION_DATE_MISSING: 'تاريخ الإنتاج ناقص.',
    DUPLICATE_MOVEMENT_ROW: 'السطر ده مكرر في الملف.',
    IMPORT_ITEM_MISSING: 'صنف في الملف مش موجود في السجل.',
    IMPORT_CHAMBER_UNKNOWN: 'عنبر في الملف مش معروف.',
}

export const EN_ERRORS: Record<string, string> = {
    unknown: 'Something went wrong ({{code}}), try again.',
    RATE_LIMITED: 'Too many attempts in a short time. Wait a minute and try again.',
    NETWORK_FAILED: 'The connection to the server dropped before the reply arrived, so whether it was recorded is not known. Check the record (the movement history, or the list that holds the row) before trying again, so the same thing is not recorded twice.',
    PG_DUMP_VERSION: 'The backup program on the server (pg_dump) is a different version from the database, so the copy would not restore. pg_dump has to match the database version.',
    failureUnrecorded: 'That attempt failed; the detail is in the log.',
    DB_PERMISSION_DENIED: 'The server is not allowed to write that table. Run npm run db:grants on the server and try again.',
    DB_SCHEMA_OUT_OF_DATE: 'The database is missing tables this version needs. Run npm run migrate on the server and try again.',
    RESTORE_CHECK_FAILED: 'The restore test did not finish. The reason is in the server log.',
    RESTORE_COPY_INCOMPLETE: 'The copy itself is incomplete or unreadable, so it cannot be proved. Try a newer copy; if it keeps happening, the copying on the server is the problem.',
    DISK_LOW: 'The disk is nearly full, so there is no room for the copy.',
    RESTORE_NO_CREATEDB: 'The createdb tool is not installed on the server, so the restore test cannot run.',
    CONFLICT: 'Something with that name already exists.',
    VALIDATION_FAILED: 'A field is missing or wrong. Check it and try again.',
    NOT_FOUND: 'What you asked for is not there.',
    FORBIDDEN: 'That is not available to your role.',
    UNAUTHENTICATED: 'Please sign in again.',
    INVALID_CREDENTIALS: 'Wrong username or password.',
    REFRESH_EXPIRED: 'The session has expired, please sign in again.',
    TOKEN_REUSE: 'This session was ended for security reasons, please sign in again.',
    ACCOUNT_LOCKED: 'The account is locked. Ask the administrator.',
    WEAK_PASSWORD: 'That password is too weak. Choose a longer one with letters and numbers.',
    PASSWORD_CHANGE_REQUIRED: 'Change your password first.',
    USERNAME_TAKEN: 'That username is taken, choose another.',
    LAST_ADMIN: 'You cannot remove the last administrator.',
    WAREHOUSE_NOT_ASSIGNED: 'This chamber is not assigned to you.',
    WAREHOUSE_CODE_TAKEN: 'That chamber code is already used.',
    WAREHOUSE_UNKNOWN: 'That chamber is not in the register.',
    ITEM_CODE_TAKEN: 'That item code is already used.',
    ITEM_HAS_STOCK: 'That item still has stock and cannot be removed.',
    ITEM_UNKNOWN: 'That item is not in the register.',
    ALREADY_DECIDED: 'That request was already decided.',
    ALREADY_REVERSED: 'That movement was already reversed.',
    PERMIT_MISSING: 'That permit is not there.',
    PERMIT_DUPLICATE: 'That permit is already recorded.',
    PERMIT_AMBIGUOUS: 'More than one permit has that number; say which one.',
    PERMIT_NOT_APPROVED: 'That permit is not approved yet.',
    PERMIT_NOT_DRAFT: 'That permit is not a draft and cannot be edited.',
    PERMIT_NOT_OPEN: 'That permit is closed.',
    PERMIT_NEEDS_DIRECTION: 'Say whether the permit is incoming or outgoing.',
    QTY_MISSING: 'The quantity is missing.',
    QTY_ZERO: 'The quantity must be more than zero.',
    QTY_NEGATIVE: 'A negative quantity is not allowed.',
    QTY_FRACTIONAL: 'Cartons must be a whole number.',
    BATCH_MISSING: 'That batch is not there.',
    BATCH_EXISTS: 'That batch is already recorded.',
    BATCH_EXPIRED: 'That batch has expired.',
    BATCH_CHANGED: 'The batch changed while you were working. Open the screen again.',
    BACKUP_RUNNING: 'A backup is being written right now, wait for it to finish.',
    BACKUP_NOT_READY: 'The backup is not ready yet.',
    NO_BACKUP: 'There is no backup available.',
    TOOL_MISSING: 'A program this needs is not installed on the machine.',
    PDF_NO_BROWSER: 'The server has no browser to draw the PDF.',
    PDF_RENDER_FAILED: 'The PDF did not come out, try again.',
    DB_UNAVAILABLE: 'The database is not reachable right now, try again.',
    RETRY_LATER: 'The service is busy, try again in a moment.',
    PAYLOAD_TOO_LARGE: 'The file is larger than allowed.',
    UNSUPPORTED_MEDIA_TYPE: 'That file type is not supported.',
    INTERNAL: 'The server hit an error, try again.',
    BAD_REQUEST: 'The request is not right.',
    IMPORT_ALREADY_COMMITTED: 'That import was already committed.',
    IMPORT_ALREADY_UNDONE: 'That import was already undone.',
    IMPORT_NOT_COMMITTED: 'That import was not committed.',
    IMPORT_NOT_LATEST: 'A newer import exists.',
    IMPORT_HAS_DATA: 'There is recorded data; this cannot be done.',
    IMPORT_ROWS_REJECTED: 'The file has rejected rows; fix them first.',
    IMPORT_TOKEN_EXPIRED: 'That review has expired, upload the file again.',
    SHEET_NOT_RECOGNISED: 'That file is not recognised as a stock sheet.',
    DATE_INVALID: 'The date is wrong.',
    DATE_MISSING: 'The date is missing.',
    DATE_AMBIGUOUS: 'The date is ambiguous; say which one.',
    EXPIRY_MISMATCH: 'The expiry does not match the batch.',
    SHELF_LIFE_MISSING: 'That item has no shelf life recorded.',
    SHELF_LIFE_OVERLAP: 'The shelf-life periods overlap.',
    COUNT_ALREADY_OPEN: 'A count is already open.',
    COUNT_CLOSED: 'That count is closed.',
    COUNT_STALE: 'That count is out of date; start a new one.',
    STOREKEEPER_UNKNOWN: 'That storekeeper is not known.',
    STOREKEEPER_UNMAPPED: 'A storekeeper name in the file is not linked to an account.',
    LINE_ALREADY_MOVED: 'That line already moved.',
    LINE_DIRECTION_MISMATCH: 'The line direction does not match the permit.',
    PRODUCTION_AFTER_MOVEMENT: 'The production date is after the movement.',
    PRODUCTION_DATE_MISSING: 'The production date is missing.',
    DUPLICATE_MOVEMENT_ROW: 'That row is repeated in the file.',
    IMPORT_ITEM_MISSING: 'An item in the file is not in the register.',
    IMPORT_CHAMBER_UNKNOWN: 'A chamber in the file is not known.',
}

export interface ErrorDescription {
  /** The server's code, or `UNKNOWN` when the failure did not carry one. */
  code: string
  /** False when this app has no sentence for the code. */
  known: boolean
  /** One short sentence: what went wrong. */
  sentence: string
  /** One short sentence: what to do about it. */
  next: string
  /** The two together, for a line that has room for both. */
  text: string
  /** The server's own id for the failed request, when it sent one. */
  requestId: string | null
}

function languageOf(lang: string | undefined): ErrorLang {
  return lang === 'en' ? 'en' : 'ar'
}

/**
 * Any failure, as the screen should say it.
 *
 * An `ApiError` carries the code the server chose; anything else is a bug or a
 * broken connection, and neither has words worth showing. Nothing here prints
 * the server's own sentence, so the Arabic screen cannot leak English.
 */
export function describeError(failure: unknown, lang?: string): ErrorDescription {
  const language = languageOf(lang)
  const code =
    typeof failure === 'object' && failure !== null && typeof (failure as { code?: unknown }).code === 'string'
      ? ((failure as { code: string }).code)
      : 'UNKNOWN'
  const details =
    typeof failure === 'object' && failure !== null && typeof (failure as { details?: unknown }).details === 'object'
      ? ((failure as { details?: Record<string, unknown> }).details ?? {})
      : {}
  const requestId = typeof details.requestId === 'string' && details.requestId !== '' ? details.requestId : null
  const table = language === 'ar' ? AR_ERRORS : EN_ERRORS
  const known = typeof table[code] === 'string'
  const sentence = known ? table[code] : GENERIC[language]
  const next = NEXT_STEPS[code]?.[language] ?? (language === 'ar' ? GENERIC_NEXT.ar : GENERIC_NEXT.en)
  return {
    code,
    known,
    sentence,
    next,
    text: `${sentence} ${next}`,
    requestId,
  }
}

const GENERIC_NEXT = {
  ar: 'جرّب تاني، ولو المشكلة اتكررت ابعت رقم الطلب للمسؤول.',
  en: 'Try again; if it keeps happening, send the request id to the administrator.',
}

/** The sentence alone, which is what most lines need. */
export function errorSentence(failure: unknown, lang?: string): string {
  return describeError(failure, lang).sentence
}

/** The sentence and the next step, for a form that has the room. */
export function errorTextFor(failure: unknown, lang?: string): string {
  return describeError(failure, lang).text
}
