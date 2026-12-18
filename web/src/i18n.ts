/**
 * Two languages, Arabic first (plan section 4.10: Arabic is the language of the
 * storekeeper's phone, English is the office's).
 *
 * The Arabic strings below are provisional. The plan is explicit that the labels
 * the storekeepers actually use have to be collected from them on the floor
 * before the interface is final, so every string lives in this one file and
 * nothing in a component hard-codes text.
 */
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'

export const resources = {
  ar: {
    translation: {
      app: { name: 'الإسلامية 1', subtitle: 'صرف من العنابر' },
      nav: { dispatch: 'صرف', outbox: 'قائمة الانتظار', approvals: 'الموافقات' },
      outbox: {
        sendAll: 'إرسال الآن',
        empty: 'لا شيء في صندوق الانتظار',
        emptyHint: 'كل صرف يُسجل بدون شبكة يظهر هنا حتى يصل.',
        status: { queued: 'في الانتظار', syncing: 'يُرسل', failed: 'فشل', conflict: 'يحتاج قراراً', done: 'تم' },
      },
      status: { online: 'متصل', offline: 'بدون شبكة', queued: '{{count}} في الانتظار' },
      dispatch: {
        title: 'صرف كراتين',
        chamber: 'عنبر',
        batch: 'رقم الدفعة',
        item: 'الصنف',
        available: 'المتاح',
        ofBatch: 'من {{qty}} في هذه الدفعة',
        chamberTotal: 'العنبر فيه {{qty}}',
        daysLeft: 'باقي {{count}} يوم',
        daysLeft_one: 'باقي يوم واحد',
        daysLeft_two: 'باقي يومين',
        daysLeft_few: 'باقي {{count}} أيام',
        daysLeft_many: 'باقي {{count}} يوماً',
        daysLeft_zero: 'ينتهي اليوم',
        cartons: 'الكمية بالكراتين',
        decimal: 'أو اكتب الكمية',
        half: 'نصف',
        over: 'أكثر من الرصيد المتاح',
        permit: 'رقم الإذن',
        permitHint: 'اكتب رقم الإذن من الورقة',
        destination: 'الوجهة',
        receiver: 'المستلم',
        destinationRequired: 'اختار الوجهة الأول قبل ما تسجل الصرف.',
        receiverRequired: 'اكتب اسم المستلم قبل ما تسجل الصرف.',
        submit: 'تسجيل الصرف',
        more: 'زيادة',
        less: 'إنقاص',
        chooseBatch: 'اختر الدفعة',
        changeBatch: 'تغيير',
        produced: 'الإنتاج',
        expires: 'الانتهاء',
        approval: 'يحتاج موافقة',
        auto: 'يُسجل مباشرة',
        saved: 'تم التسجيل',
        queuedOffline: 'محفوظ على الجهاز وسيُرسل عند عودة الشبكة',
        recorded: 'تم تسجيل الصرف',
        loading: 'جارٍ تحميل الدفعات…',
        none: 'لا توجد دفعات متاحة',
        noneHint: 'الدفعة التي لها رصيد تظهر هنا. لو كنت متأكداً أنها موجودة، أعد المحاولة.',
        errorTitle: 'تعذر تحميل الدفعات',
        errorBody: 'الطلبات لم تصل. تحقق من الشبكة ثم أعد المحاولة.',
        snapshot: 'الأرقام دي محفوظة من {{time}} — مافيش شبكة دلوقتي. الصرف هيتسجل ويتحل أول ما الشبكة ترجع.',
        noSnapshot: 'مافيش شبكة ولا نسخة محفوظة من المخزون على الجهاز، فمش ممكن تسجل صرف دلوقتي. أول ما الشبكة ترجع، افتح الصفحة مرة واحدة.',
        retry: 'إعادة المحاولة',
      },
      conflict: {
        title: 'الكمية تغيّرت',
        body: 'الكمية المطلوبة لم تعد مطابقة لما في المخزن. راجع الفرق ثم اختر.',
        requested: 'المطلوب',
        current: 'الحالي في المخزن',
        reason: 'السبب',
        unknown: 'تعذر قراءة الرصيد',
        refresh: 'تحديث الكمية',
        reduce: 'إنقاص إلى المتاح',
        cancel: 'إلغاء الطلب',
        duplicate: {
          title: 'رقم الإذن مستخدم',
          body: 'رقم الإذن ده متسجل قبل كده.',
          back: 'رجوع إلى صرف',
        },
        reasons: {
          BATCH_CHANGED: 'تغيّر رصيد الدفعة',
          // The system posts this now and takes the balance negative, so the line
          // states what will happen instead of claiming a refusal.
          INSUFFICIENT_STOCK: 'الرصيد سيكون بالسالب',
          BATCH_EXPIRED: 'الدفعة منتهية',
        },
      },
      approvals: {
        title: 'في انتظار الموافقة',
        empty: 'لا شيء في الانتظار',
        emptyHint: 'كل ما يحتاج موافقتك يظهر هنا، والأقدم أولاً.',
        loading: 'جارٍ تحميل الطلبات…',
        errorTitle: 'تعذر تحميل الطلبات',
        errorBody: 'لم تصل الطلبات. تحقق من الشبكة ثم أعد المحاولة.',
        retry: 'إعادة المحاولة',
        approved: 'تمت الموافقة',
        rejected: 'تم الرفض',
        summary: '{{count}} في الانتظار، أقدمها {{hours}} ساعة',
        waiting: 'منتظر {{hours}} ساعة',
        approve: 'موافقة',
        reject: 'رفض',
        reason: 'سبب الرفض',
      },
    },
  },
  en: {
    translation: {
      app: { name: 'Al-Islamiya 1', subtitle: 'Chamber dispatch' },
      nav: { dispatch: 'Dispatch', outbox: 'Outbox', approvals: 'Approvals' },
      outbox: {
        sendAll: 'Send now',
        empty: 'Nothing in the outbox',
        emptyHint: 'Anything you record without a network waits here until it sends.',
        status: { queued: 'queued', syncing: 'sending', failed: 'failed', conflict: 'needs a decision', done: 'sent' },
      },
      status: { online: 'Online', offline: 'No network', queued: '{{count}} queued' },
      dispatch: {
        title: 'Dispatch cartons',
        chamber: 'Chamber',
        batch: 'Batch',
        item: 'Item',
        available: 'Available',
        ofBatch: 'of {{qty}} in this batch',
        chamberTotal: 'Chamber holds {{qty}}',
        daysLeft: '{{count}} days left',
        daysLeft_one: '1 day left',
        cartons: 'Cartons',
        decimal: 'Or type the quantity',
        half: 'Half',
        over: 'More than the balance',
        permit: 'Permit number',
        permitHint: 'Type the number printed on the paper',
        destination: 'Destination',
        receiver: 'Receiver',
        destinationRequired: 'Choose the destination before recording the dispatch.',
        receiverRequired: 'Type the receiver before recording the dispatch.',
        submit: 'Record dispatch',
        more: 'Increase',
        less: 'Decrease',
        chooseBatch: 'Pick a batch',
        changeBatch: 'Change',
        produced: 'Produced',
        expires: 'Expires',
        approval: 'Needs approval',
        auto: 'Posts directly',
        saved: 'Recorded',
        queuedOffline: 'Saved on the phone, sends when the network returns',
        recorded: 'Dispatch recorded',
        loading: 'Loading batches…',
        none: 'No batches available',
        noneHint: 'A batch with a balance appears here. If you know one exists, try again.',
        errorTitle: 'Could not load batches',
        errorBody: 'The request did not arrive. Check the network and try again.',
        snapshot: 'These numbers were saved at {{time}} — there is no network now. The dispatch is recorded and settles when the network returns.',
        noSnapshot: 'No network and no saved copy of the stock on this device, so a dispatch cannot be recorded right now. Open this page once when the network is back.',
        retry: 'Try again',
      },
      conflict: {
        title: 'Quantity changed',
        body: 'The requested quantity no longer matches the stock. Check the difference, then choose.',
        requested: 'Requested',
        current: 'In stock',
        reason: 'Reason',
        unknown: 'Balance unreadable',
        refresh: 'Refresh quantity',
        reduce: 'Reduce to available',
        cancel: 'Cancel request',
        duplicate: {
          title: 'Permit number already used',
          body: 'That permit number is already recorded.',
          back: 'Back to the dispatch',
        },
        reasons: {
          BATCH_CHANGED: 'Batch balance changed',
          INSUFFICIENT_STOCK: 'Balance will go negative',
          BATCH_EXPIRED: 'Batch expired',
        },
      },
      approvals: {
        title: 'Waiting for approval',
        empty: 'Nothing waiting',
        emptyHint: 'Anything that needs your approval appears here, oldest first.',
        loading: 'Loading requests…',
        errorTitle: 'Could not load requests',
        errorBody: 'The request did not arrive. Check the network and try again.',
        retry: 'Try again',
        approved: 'Approved',
        rejected: 'Rejected',
        summary: '{{count}} waiting, oldest {{hours}}h',
        waiting: 'waiting {{hours}}h',
        approve: 'Approve',
        reject: 'Reject',
        reason: 'Reason for rejection',
      },
    },
  },
} as const

export type Lang = keyof typeof resources

export function startI18n(lang: Lang) {
  void i18next.use(initReactI18next).init({
    resources,
    lng: lang,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  })
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  return i18next
}

export default i18next

/**
 * Phase 4 screens. Kept in one object so every label still lives in this file
 * (plan section 4.10): nothing in a component hard-codes text.
 */
const arPhase4 = {
  nav: { queue: 'قائمة الموافقات', reports: 'التقارير', audit: 'سجل التدقيق', viewer: 'العرض' },
  // The band says what the stock is, not what colour it was painted: the owner
  // read "برتقالي" on screen and asked what a colour had to do with his stock.
  bandValue: {
    green: 'طازج',
    ok: 'طازج',
    yellow: 'قريب الانتهاء',
    orange: 'قريب الانتهاء',
    red: 'قريب الانتهاء',
    expired: 'منتهي',
  },
  admin: {
    loading: 'جارٍ التحميل…',
    cancel: 'إلغاء',
    confirm: 'تأكيد',
    forbidden: 'هذه الشاشة ليست لدورك.',
    queue: {
      title: 'قائمة الموافقات',
      waiting: '{{count}} في الانتظار، أقدمها {{hours}} ساعة',
      late: 'أقدم طلب ينتظر {{hours}} ساعة',
      empty: 'لا شيء في الانتظار.',
      chamber: 'العنبر',
      selectChamber: 'تحديد الكل',
      clearChamber: 'إلغاء التحديد',
      produced: 'الإنتاج',
      expires: 'الانتهاء',
      asked: 'المطلوب',
      available: 'المتاح الآن',
      permit: 'الإذن',
      selected: '{{count}} محدد · {{cartons}} كرتونة',
      approve: 'موافقة',
      reject: 'رفض',
      confirmApprove: 'تأكيد الموافقة',
      confirmReject: 'تأكيد الرفض',
      note: 'ملاحظة (اختياري)',
      reason: 'السبب',
      result: 'النتيجة',
      approved: 'تمت الموافقة على {{count}} · {{cartons}} كرتونة',
      rejected: 'تم رفض {{count}}',
    },
    reports: {
      title: 'التقارير',
      turnover: 'معدل الدوران',
      age: 'متوسط العمر (يوم)',
      expired: 'كراتين منتهية',
      perDay: 'صرف في اليوم',
      aging: 'الطلبات المنتظرة',
      chamber: 'العنبر',
      count: 'العدد',
      oldest: 'الأقدم (ساعة)',
      permitGaps: 'أرقام الإذن الناقصة',
      chamberId: 'العنبر',
      year: 'السنة',
      check: 'فحص',
      gapResult: 'من {{start}} إلى {{end}} · استُخدم {{used}} · ناقص {{missing}}',
      expiry: 'الصلاحية',
      reconciliation: 'المطابقة اليومية',
      reconciliationNote: 'أرقام النظام لهذا اليوم، تُقارن بورقة الإكسل.',
      line: 'البند',
      cartons: 'كراتين',
      opening: 'الرصيد الافتتاحي',
      inflow: 'وارد',
      outflow: 'صادر',
      adjustmentIn: 'تسوية وارد',
      adjustmentOut: 'تسوية صادر',
      reversal: 'عكس',
      closing: 'الرصيد الختامي',
      produced: 'الإنتاج',
      expires: 'الانتهاء',
      daysLeft: 'الأيام المتبقية',
      item: 'الصنف',
      daysOverdue: 'متأخر {{days}} يوم',
      expiryLead: 'الترتيب بالأقرب انتهاءً: ابدأ بصرف أول سطر، والمنتهي يُسحب قبل أن يخرج غيره.',
      band: 'الصلاحية',
      print: 'طباعة التقرير',
    },
    audit: {
      title: 'سجل التدقيق',
      filterBy: 'فلترة بتاريخ السجل',
      from: 'من',
      to: 'إلى',
      refresh: 'تحديث',
      count_zero: 'لا سطور',
      count_one: 'سطر واحد',
      count_two: 'سطران',
      count_few: '{{count}} سطور',
      count_many: '{{count}} سطراً',
      count_other: '{{count}} سطر',
      when: 'الوقت',
      who: 'من',
      action: 'الإجراء',
      entity: 'السجل',
      verify: 'تحقّق من السجل',
      verifying: 'جارٍ التحقق…',
      verifyOk_one: 'السجل سليم: سطر واحد تحققنا منه وكل رابط في مكانه.',
      verifyOk_two: 'السجل سليم: سطران تحققنا منهما وكل رابط في مكانه.',
      verifyOk_few: 'السجل سليم: {{count}} سطور تحققنا منها وكل رابط في مكانه.',
      verifyOk_many: 'السجل سليم: {{count}} سطراً تحققنا منها وكل رابط في مكانه.',
      verifyOk_other: 'السجل سليم: {{count}} سطر تحققنا منه وكل رابط في مكانه.',
      verifyBroken_one: 'السجل مكسور عند السطر {{id}}: لا سطر سليم قبله.',
      verifyBroken_two: 'السجل مكسور عند السطر {{id}}: سطران سليمان قبله.',
      verifyBroken_few: 'السجل مكسور عند السطر {{id}}: {{count}} سطور سليمة قبله.',
      verifyBroken_many: 'السجل مكسور عند السطر {{id}}: {{count}} سطراً سليماً قبله.',
      verifyBroken_other: 'السجل مكسور عند السطر {{id}}: {{count}} سطر سليم قبله.',
      verifyFailed: 'تعذّر إتمام التحقق.',
      verifyEmpty: 'لا سطور في هذه المدة لنتحقق منها.',
      pagerState: 'صفحة {{page}} من {{pages}} · {{total}} سجل',
      noteCleared: 'مُسحت الملاحظة',
    },
    approvals: { summary: '{{count}} في الانتظار، أقدمها {{hours}} ساعة', waiting: 'منتظر {{hours}} ساعة' },
  },
  viewer: {
    title: 'المخزون',
    cartons: 'كراتين في المخزن',
    cartonsCol: 'كراتين',
    batches: 'دفعات',
    expired: 'كراتين منتهية',
    empty: 'لا يوجد مخزون بعد',
    emptyHint: 'يظهر هنا ما في العنابر من كراتين، صفًا لكل صنف ودفعة.',
    perDay: 'صرف في اليوم',
    stock: 'المخزون',
    chamber: 'العنبر',
    item: 'الصنف',
    band: 'الصلاحية',
    batches2: 'الدفعات',
    production: 'الإنتاج',
    expiryCol: 'الانتهاء',
    batchRef: 'الدفعة',
    // Arabic counts in four forms: one batch, two (دفعتين), 3-10 (دفعات), 11+
    // (دفعة). One key printed «2 دفعة», which reads wrong to the owner.
    itemTotal_zero: '{{cartons}} كرتونة · لا دفعات',
    itemTotal_one: '{{cartons}} كرتونة · دفعة واحدة',
    itemTotal_two: '{{cartons}} كرتونة · دفعتين',
    itemTotal_few: '{{cartons}} كرتونة · {{count}} دفعات',
    itemTotal_many: '{{cartons}} كرتونة · {{count}} دفعة',
    itemTotal_other: '{{cartons}} كرتونة · {{count}} دفعة',
  },
}

const enPhase4 = {
  nav: { queue: 'Queue', reports: 'Reports', audit: 'Audit', viewer: 'Overview' },
  bandValue: {
    green: 'Fresh',
    ok: 'Fresh',
    yellow: 'Near expiry',
    orange: 'Near expiry',
    red: 'Near expiry',
    expired: 'Expired',
  },
  admin: {
    loading: 'Loading…',
    cancel: 'Cancel',
    confirm: 'Confirm',
    forbidden: 'This screen is not for your role.',
    queue: {
      title: 'Approval queue',
      waiting: '{{count}} waiting, oldest {{hours}}h',
      late: 'The oldest request has waited {{hours}}h',
      empty: 'Nothing is waiting.',
      chamber: 'Chamber',
      selectChamber: 'Select all',
      clearChamber: 'Clear',
      produced: 'Produced',
      expires: 'Expires',
      asked: 'Asked',
      available: 'Available now',
      permit: 'Permit',
      selected: '{{count}} selected · {{cartons}} cartons',
      approve: 'Approve',
      reject: 'Reject',
      confirmApprove: 'Confirm approval',
      confirmReject: 'Confirm rejection',
      note: 'Note (optional)',
      reason: 'Reason',
      result: 'Result',
      approved: '{{count}} approved · {{cartons}} cartons',
      rejected: '{{count}} rejected',
    },
    reports: {
      title: 'Reports',
      turnover: 'Turnover',
      age: 'Average age (days)',
      expired: 'Expired cartons',
      perDay: 'Dispatches per day',
      aging: 'Waiting requests',
      chamber: 'Chamber',
      count: 'Count',
      oldest: 'Oldest (hours)',
      permitGaps: 'Missing permit numbers',
      chamberId: 'Chamber',
      year: 'Year',
      check: 'Check',
      gapResult: '{{start}} to {{end}} · {{used}} used · {{missing}} missing',
      expiry: 'Expiry',
      reconciliation: 'Daily reconciliation',
      reconciliationNote: 'The system figures for the day, to sit beside the workbook.',
      line: 'Line',
      cartons: 'Cartons',
      opening: 'Opening',
      inflow: 'In',
      outflow: 'Out',
      adjustmentIn: 'Adjustment in',
      adjustmentOut: 'Adjustment out',
      reversal: 'Reversal',
      closing: 'Closing',
      produced: 'Produced',
      expires: 'Expires',
      daysLeft: 'Days left',
      item: 'Item',
      daysOverdue: '{{days}} days overdue',
      expiryLead: 'Sorted by what expires soonest: dispatch the first row, and pull anything expired before it goes out.',
      openBatch: 'Open the batch in stock',
      band: 'Freshness',
      print: 'Print report',
    },
    audit: {
      title: 'Audit log',
      filterBy: 'Filter by date',
      from: 'From',
      to: 'To',
      refresh: 'Refresh',
      count_one: '{{count}} row',
      count_other: '{{count}} rows',
      when: 'When',
      who: 'Who',
      action: 'Action',
      entity: 'Entity',
      verify: 'Verify the log',
      verifying: 'Verifying…',
      verifyOk_one: 'The log is intact: one row checked and its link holds.',
      verifyOk_other: 'The log is intact: {{count}} rows checked and every link holds.',
      verifyBroken_one: 'The log breaks at row {{id}}: no row before it is intact.',
      verifyBroken_other: 'The log breaks at row {{id}}: {{count}} rows before it are intact.',
      verifyFailed: 'The check could not finish.',
      verifyEmpty: 'No rows in this period to check.',
      pagerState: 'Page {{page}} of {{pages}} · {{total}} rows',
      noteCleared: 'Note cleared',
    },
    approvals: { summary: '{{count}} waiting, oldest {{hours}}h', waiting: 'waiting {{hours}}h' },
  },
  viewer: {
    /* The tab is labelled المخزون, so the page says the same. Two screens both
       titled نظرة عامة is what made the owner's report hard to place. */
    title: 'Stock',
    cartons: 'Cartons in stock',
    cartonsCol: 'Cartons',
    batches: 'Batches',
    expired: 'Expired cartons',
    empty: 'No stock yet',
    emptyHint: 'What the chambers hold appears here, one row per item and batch.',
    perDay: 'Dispatches per day',
    stock: 'Stock',
    chamber: 'Chamber',
    item: 'Item',
    band: 'Freshness',
    batches2: 'Batches',
    production: 'Produced',
    expiryCol: 'Expires',
    batchRef: 'Batch',
    itemTotal_one: '{{cartons}} cartons · {{count}} batch',
    itemTotal_other: '{{cartons}} cartons · {{count}} batches',
  },
}

function mergeDeep(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(source)) {
    const current = target[key]
    if (value && typeof value === 'object' && current && typeof current === 'object') {
      mergeDeep(current as Record<string, unknown>, value as Record<string, unknown>)
    } else {
      target[key] = value
    }
  }
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arPhase4)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enPhase4)

/**
 * Direction B: the shell, the login screen, the overview, the users screen and
 * the settings screen. Same rule as above: every string lives here, Arabic
 * first, and the Arabic follows the workbook's vocabulary (عنبر, صنف, إذن,
 * أمين المخزن).
 */
const arPhase5 = {
  /* The four menus the desk bar groups its screens under. */
  navGroup: {
    stock: 'المخزون',
    movement: 'الحركة',
    reports: 'التقارير',
    admin: 'الإدارة',
  },
  nav: {
    overview: 'نظرة عامة',
    queue: 'قائمة الموافقات',
    reports: 'التقارير',
    audit: 'سجل التدقيق',
    users: 'المستخدمون والصلاحيات',
    settings: 'الإعدادات',
    viewer: 'المخزون',
    dispatch: 'صرف',
    outbox: 'الانتظار',
    approvals: 'الموافقات',
    counts: 'الجرد الفعلي',
    backups: 'النسخ الاحتياطي',
  },
  shell: {
    signedInAs: 'الداخل: {{name}}',
    chamber: 'عنبرك: {{names}}',
    noChamber: 'لم يُسند إليك عنبر بعد',
    printCountSheet: 'طباعة ورقة جرد {{chamber}}',
    role: { admin: 'مدير النظام', storekeeper: 'أمين المخزن', viewer: 'مشاهد' },
    logout: 'خروج',
    demo: 'بيانات تجريبية',
    skin: { switch: 'تبديل المظهر' },
  },
  common: {
    pickDate: 'اختيار من التقويم',
    badDate: 'اكتب التاريخ هكذا: يوم-شهر-سنة',
    negativeQty: 'بالسالب',
    negativeQtyHint: 'الرصيد بالسالب: خرج من العنبر أكثر مما كان فيه. صحّحه بتسوية أو تصفير.',
    cancel: 'إلغاء',
    confirm: 'تأكيد',
    save: 'حفظ',
    close: 'إغلاق',
    retry: 'إعادة المحاولة',
    loading: 'جارٍ التحميل…',
    copy: 'نسخ',
    copied: 'تم النسخ',
    optional: 'اختياري',
    showPassword: 'إظهار كلمة المرور',
    hidePassword: 'إخفاء كلمة المرور',
  },
  login: {
    title: 'الدخول',
    sub: 'اسم المستخدم وكلمة المرور التي سلّمها لك المدير.',
    username: 'اسم المستخدم',
    password: 'كلمة المرور',
    submit: 'دخول',
    busy: 'جارٍ الدخول…',
    errorTitle: 'لم يتم الدخول',
    invalid: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
    locked: 'الحساب مقفل مؤقتاً بعد محاولات فاشلة. حاول بعد ربع ساعة.',
    lockedTitle: 'الحساب مقفل مؤقتاً',
    lockedUntil: 'الحساب مقفل حتى {{time}}.',
    lockedAttempts: 'بعد {{count}} محاولات دخول خاطئة.',
    lockedHelp: 'انتظر حتى هذا الوقت وحاول مرة أخرى، أو اطلب من المسؤول إعادة تعيين كلمة المرور.',
    network: 'لم يصل الطلب. تحقق من الشبكة ثم أعد المحاولة.',
    server: 'وصل الطلب إلى الخادم ورفضه بسبب خطأ داخلي. أعد المحاولة، وإن تكرر أرسل رقم الطلب للمدير.',
  },
  overview: {
    title: 'نظرة عامة',
    ownWork: 'شغلك',
    ownWorkHint: 'الأرقام فوق على مستوى المخزن كله. صرفك وحركة عنابرك في صفحات صرف والانتظار والمخزون.',
    /* The 30-day window belongs to two cards, not five. Say which. */
    sub: 'الدوران والصرف عن آخر ٣٠ يومًا، والباقي كما هو الآن.',
    /* Said only when a chamber is below zero: the shortage has to be a sentence
       on the screen the office opens first, not a number to go looking for. */
    negative: 'في {{count}} دفعة رصيد بالسالب. صحّحها بتسوية أو جرد من العنابر.',
    turnover: 'معدل الدوران',
    avgAge: 'متوسط العمر بالأيام',
    expired: 'كراتين منتهية',
    perDay: 'صرف في اليوم',
    /* This panel counts old dispatch rows over 24 hours old; the card above it
       counts every document waiting, permits included. Two populations, so two
       labels that say what each one is. */
    aging: 'دفعات قديمة تنتظر',
    agingHint: 'أكثر من ٢٤ ساعة، من سجل الصرف القديم',
    chamber: 'العنبر',
    count: 'العدد',
    oldest: 'أقدمها بالساعات',
    empty: 'لا شيء في الانتظار',
    emptyHint: 'كل ما سُجّل من الصرف تم اعتماده أو رفضه.',
    backlog: 'بانتظار قرار',
  },
  backups: {
    title: 'النسخ الاحتياطي',
    sub: 'نسخة من قاعدة البيانات: بضغطة زر، ونسخة تلقائية كل ليلة.',
    take: 'خذ نسخة الآن',
    taking: 'جاري أخذ النسخة…',
    nightly: 'النسخة الليلية',
    nightlyHint:
      'تُؤخذ نسخة تلقائيًا مرة كل ليلة بعد الساعة الثانية صباحًا. إذا كان الجهاز مغلقًا في ذلك الوقت تُؤخذ عند تشغيله. تُحفظ آخر ٣٠ ليلة.',
    list: 'النسخ',
    when: 'الوقت',
    kind: 'النوع',
    kindOf: { manual: 'بضغطة', nightly: 'ليلية' },
    size: 'الحجم',
    state: 'الحالة',
    statusOf: { running: 'جاري الكتابة', done: 'تمت', failed: 'فشلت' },
    download: 'تنزيل',
    empty: 'لا توجد نسخة بعد. خذ نسخة الآن.',
    failed: 'تعذر عرض النسخ',
    health: 'حالة النسخ',
    healthNeedsServer: 'حالة النسخ تُقرأ من السيرفر، مش متاحة في العرض التجريبي.',
    lastCopy: 'آخر نسخة',
    lastFailed: 'آخر محاولة فشلت: {{why}}',
    secondCopy: 'نسخة تانية',
    lastCheck: 'تجربة الاسترجاع',
    hours_zero: 'الآن',
    hours_one: 'ساعة',
    hours_two: 'ساعتين',
    hours_few: '{{count}} ساعات',
    hours_many: '{{count}} ساعة',
    hours_other: '{{count}} ساعة',
    never: 'لسه ما اتاخدتش',
    copyOk: 'موجودة على قرص تاني',
    copySameDisk: 'موجودة، بس على نفس القرص',
    copyOff: 'مفيش مكان تاني متحدد',
    copyProblem: 'ناقصة',
    drill: 'جرّب الاسترجاع',
    drilling: 'بيجرّب الاسترجاع…',
    drillPassed: 'النسخة رجعت سليمة: كل جدول اتقارن واتطابق.',
    drillFailed: 'النسخة ما رجعتش سليمة.',
    drillKept: 'قاعدة التجربة ما اتمسحتش، لازم تمسحها بإيدك.',
    drillNoCopy: 'مفيش نسخة كاملة تتحرب لسه. خد نسخة الأول وبعدين جرّبها.',
    drillBusy: 'فيه نسخة بتتكتب دلوقتي. استنى تخلص وبعدين جرّب.',
    drillNoTool: 'أداة الاسترجاع مش موجودة على الجهاز. ضيف مسار psql في الإعدادات زي pg_dump.',
    checkNever: 'لسه ما اتعملتش',
    checkPassed: 'نجحت',
    checkFailed: 'فشلت',
    checkCounts: '{{tables}} جدول · {{rows}} صف',
    checkTables: 'جداول اختلفت: {{tables}}',
  },
  counts: {
    title: 'الجرد الفعلي',
    sub: 'عدّ ما في العنبر، والنظام يحسب الفرق ويحوّله تسوية بسبب واضح.',
    filter: 'الحالة',
    allStatuses: 'كل الحالات',
    list: 'الجردات',
    empty: 'لا جردات بعد. افتح جرداً جديداً من الأعلى.',
    pagerState: 'صفحة {{page}} من {{pages}} · {{total}} جرد',
    status: { draft: 'مفتوح', closed: 'مغلق' },
    col: {
      chamber: 'العنبر',
      opened: 'تاريخ الفتح',
      by: 'فتحه',
      lines: 'الأصناف',
      counted: 'عُدّ منها',
      differences: 'فروق',
      status: 'الحالة',
      item: 'الصنف',
      expiry: 'الصلاحية',
      book: 'الدفتري',
      countedQty: 'المعدود',
      diff: 'الفرق',
    },
    new: {
      title: 'جرد جديد',
      chamber: 'العنبر',
      pick: 'اختر العنبر',
      note: 'ملاحظة (اختياري)',
      open: 'افتح الجرد',
      hint: 'الفتح ينسخ الرصيد الدفتري لكل صنف في العنبر. جرد واحد مفتوح لكل عنبر.',
    },
    detail: {
      title: 'جرد {{chamber}}',
      sub: '{{status}} · فُتح {{opened}} بواسطة {{by}}',
      back: 'رجوع',
      lines: 'أصناف الجرد',
      refresh: 'حدّث الأصناف',
      net: 'صافي الفرق',
      stale: 'الرصيد الدفتري اتحرك في {{count}} صنف بعد الفتح. اضغط "حدّث الأصناف" قبل الإغلاق.',
      moved: 'الرصيد اتحرك',
      close: 'إغلاق الجرد',
      cancel: 'إلغاء الجرد',
      closedLine: 'أُغلق بواسطة {{by}} في {{at}}.',
    },
    close: {
      title: 'إغلاق الجرد',
      body: 'سيتم تحويل {{differences}} فرق إلى حركات تسوية بسبب "جرد فعلي"، ويصبح الرصيد الدفتري مطابقاً للمعدود. صافي الفرق {{net}}. لا يمكن التراجع بعد الإغلاق.',
      note: 'سبب أو ملاحظة تُكتب على الحركات (اختياري)',
      confirm: 'أغلق وسوِّ الفروق',
    },
    cancel: {
      title: 'إلغاء الجرد',
      body: 'سيُحذف هذا الجرد المفتوح ولا يبقى منه أثر في الأرصدة. الأصناف التي عُدّت تُفقد.',
      confirm: 'احذف الجرد',
    },
  },
  users: {
    title: 'المستخدمون والصلاحيات',
    pagerState: 'صفحة {{page}} من {{pages}} · {{total}} حساب',
    sub_one: 'حساب واحد',
    sub_two: 'حسابان',
    sub_few: '{{count}} حسابات',
    sub_many: '{{count}} حساباً',
    sub_other: '{{count}} حساب',
    subZero: 'لا حسابات بعد',
    search: 'بحث بالاسم أو اسم المستخدم',
    filterAll: 'كل الأدوار',
    add: 'إضافة مستخدم',
    col: {
      user: 'المستخدم',
      role: 'الدور',
      chambers: 'العنابر',
      status: 'الحالة',
      activity: 'آخر نشاط',
      actions: 'إجراءات',
    },
    active: 'نشط',
    inactive: 'موقوف',
    lockedUntil: 'مقفل حتى {{time}}',
    allChambers: 'كل العنابر',
    never: 'لم يدخل بعد',
    edit: 'تعديل',
    reset: 'كلمة المرور',
    deactivate: 'إيقاف',
    reactivate: 'تفعيل',
    selectHint: 'اختر مستخدماً لعرض تفاصيله.',
    empty: 'لا مستخدمين مطابقين',
    emptyHint: 'غيّر البحث أو أضف حساباً جديداً.',
    error: 'تعذر تحميل المستخدمين',
    form: {
      addTitle: 'مستخدم جديد',
      editTitle: 'تعديل المستخدم',
      fullName: 'الاسم الكامل',
      username: 'اسم المستخدم',
      usernameHint: 'حروف إنجليزية صغيرة وأرقام ونقطة وشرطة، من ٣ إلى ٤٠ حرفاً',
      role: 'الدور',
      chambers: 'العنابر المسموحة',
      chambersHint: 'العنابر تُحدد لأمين المخزن فقط؛ المدير والمشاهد يرون كل العنابر.',
      create: 'إنشاء الحساب',
      save: 'حفظ التعديلات',
    },
    resetDialog: {
      title: 'كلمة مرور جديدة لـ {{username}}',
      body: 'ستُلغى كل جلساته المفتوحة الآن، وسيُطلب منه تغيير كلمة المرور عند أول دخول.',
      how: 'كيف نضع كلمة المرور؟',
      generate: 'أنشئ واحدة',
      typed: 'أكتبها أنا',
      password: 'كلمة المرور التي ستسلّمها له',
      hint: 'عشرة أحرف على الأقل، ولا تكون اسم المستخدم ولا من الكلمات الشائعة.',
      confirm: 'تعيين كلمة المرور',
    },
    temp: {
      title: 'كلمة مرور مؤقتة',
      body: 'تُعرض مرة واحدة فقط. سلّمها له واطلب منه تغييرها عند أول دخول.',
      dismiss: 'تم، أخفها',
    },
    off: {
      title: 'إيقاف الحساب',
      body: 'سيفقد الوصول فوراً وتُلغى جلساته. السبب يُسجّل في سجل التدقيق.',
      reason: 'السبب',
      confirm: 'إيقاف',
    },
    activity: {
      title: 'النشاط',
      movements: 'حركات مسجلة',
      approvals: 'قرارات اعتماد',
      lastLogin: 'آخر دخول',
    },
    matrix: {
      title: 'الأدوار والصلاحيات',
      intro: 'الصلاحيات مصفوفة ثابتة في الكود، ولا تُفعّل لكل مستخدم على حدة.',
      note: 'لا يوجد تبديل صلاحية لمستخدم واحد. لتغيير ما يستطيعه شخص، غيّر دوره أو أوقف حسابه.',
      admin: 'كل شيء: العنابر والأصناف، الأذونات، الموافقات، المستخدمون، الإعدادات، الاستيراد والنسخ الاحتياطي.',
      storekeeper: 'يسجّل أذونات الصرف ويرى عنابره المخصصة له فقط، ويصدّرها. لا يرى عنابر غيره، ولا يعتمد ولا يرفض.',
      viewer: 'يقرأ كل العنابر ويصدّر، ولا يغيّر شيئاً.',
    },
  },
  settings: {
    title: 'الإعدادات',
    sub_one: 'إعداد واحد · التغيير يُسجّل باسمك في سجل التدقيق',
    sub_two: 'إعدادان · التغيير يُسجّل باسمك في سجل التدقيق',
    sub_few: '{{count}} إعدادات · التغيير يُسجّل باسمك في سجل التدقيق',
    sub_many: '{{count}} إعداداً · التغيير يُسجّل باسمك في سجل التدقيق',
    sub_other: '{{count}} إعداد · التغيير يُسجّل باسمك في سجل التدقيق',
    save: 'حفظ',
    saved: 'تم الحفظ',
    /* One save for the whole page, and it says what is waiting. */
    saveAll: 'حفظ التغييرات',
    saving: 'جارٍ الحفظ…',
    saveBar: 'حفظ تغييرات الإعدادات',
    allSaved: 'كل الإعدادات محفوظة',
    savedCount_one: 'حُفظ إعداد واحد',
    savedCount_two: 'حُفظ إعدادان',
    savedCount_few: 'حُفظت {{count}} إعدادات',
    savedCount_many: 'حُفظ {{count}} إعداداً',
    savedCount_other: 'حُفظ {{count}} إعداد',
    unsaved_zero: 'لا تغييرات غير محفوظة',
    unsaved_one: 'تغيير واحد غير محفوظ',
    unsaved_two: 'تغييران غير محفوظين',
    unsaved_few: '{{count}} تغييرات غير محفوظة',
    unsaved_many: '{{count}} تغييراً غير محفوظ',
    unsaved_other: '{{count}} تغيير غير محفوظ',
    unsavedMark: 'غير محفوظ',
    badNumber: 'أدخل رقماً',
    locked: 'مقفل',
    updatedBy: 'آخر تغيير: {{name}}',
    empty: 'لا إعدادات',
    error: 'تعذر تحميل الإعدادات',
    colState: 'الحالة',
  },
  queue: {
    /* The tab is labelled قائمة الموافقات, so the page says the same. */
    title: 'قائمة الموافقات',
    sub: '{{count}} في الانتظار، أقدمها {{hours}} ساعة',
    subEmpty: 'لا شيء في الانتظار',
    col: {
      permit: 'الإذن',
      date: 'التاريخ',
      destination: 'الوجهة',
      items: 'الأصناف',
      cartons: 'الكراتين',
      waiting: 'الانتظار',
      state: 'الحالة',
    },
    detail: 'الإذن المحدد',
    selectHint: 'اختر إذناً من القائمة لعرض سطوره واعتماده.',
    approve: 'موافقة',
    reject: 'رفض',
    approveSelected: 'موافقة على المحدد',
    selectAll: 'تحديد الكل',
    loading: 'جارٍ تحميل قائمة الانتظار…',
    empty: 'لا أذونات في الانتظار',
    emptyHint: 'كل ما سجّله أمناء المخازن تم اعتماده أو رفضه.',
    error: 'تعذر تحميل قائمة الانتظار',
  },
}

const enPhase5 = {
  navGroup: {
    stock: 'Stock',
    movement: 'Movements',
    reports: 'Reports',
    admin: 'Administration',
  },
  nav: {
    overview: 'Overview',
    queue: 'Approval queue',
    reports: 'Reports',
    audit: 'Audit log',
    users: 'Users and permissions',
    settings: 'Settings',
    viewer: 'Stock',
    dispatch: 'Dispatch',
    outbox: 'Outbox',
    approvals: 'Approvals',
    counts: 'Stock count',
    backups: 'Backups',
  },
  shell: {
    signedInAs: 'Signed in: {{name}}',
    chamber: 'Your chamber: {{names}}',
    noChamber: 'No chamber assigned to you yet',
    printCountSheet: 'Print the {{chamber}} count sheet',
    role: { admin: 'Admin', storekeeper: 'Storekeeper', viewer: 'Viewer' },
    logout: 'Log out',
    demo: 'Sample data',
    skin: { switch: 'Switch theme' },
  },
  common: {
    pickDate: 'Pick from a calendar',
    badDate: 'Write the date as day-month-year',
    negativeQty: 'negative',
    negativeQtyHint: 'This balance is below zero: more left the chamber than it held. Correct it with an adjustment or a zeroing.',
    cancel: 'Cancel',
    confirm: 'Confirm',
    save: 'Save',
    close: 'Close',
    retry: 'Try again',
    loading: 'Loading…',
    copy: 'Copy',
    copied: 'Copied',
    optional: 'optional',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
  },
  login: {
    title: 'Sign in',
    sub: 'The username and password the admin gave you.',
    username: 'Username',
    password: 'Password',
    submit: 'Sign in',
    busy: 'Signing in…',
    errorTitle: 'Could not sign in',
    invalid: 'That username or password is not right.',
    locked: 'The account is locked for a while after failed attempts. Try again in fifteen minutes.',
    lockedTitle: 'The account is locked for a while',
    lockedUntil: 'The account is locked until {{time}}.',
    lockedAttempts: 'After {{count}} failed sign-in attempts.',
    lockedHelp: 'Wait until then and try again, or ask the administrator to reset the password.',
    network: 'The request did not arrive. Check the network and try again.',
    server: 'The server received the request and failed on it. Try again, and if it keeps happening send the request id to the admin.',
  },
  overview: {
    title: 'Overview',
    ownWork: 'Your work',
    ownWorkHint: 'The numbers above cover the whole store. Your own dispatches and chamber movement are on the صرف, الانتظار and المخزون pages.',
    sub: 'Turnover and dispatch over the last 30 days; the rest as it stands now.',
    negative: '{{count}} batches sit below zero. Correct them with an adjustment or a count.',
    turnover: 'Turnover',
    avgAge: 'Average age in days',
    expired: 'Expired cartons',
    perDay: 'Dispatches per day',
    aging: 'Old dispatches waiting',
    agingHint: 'over 24 hours old, from the older dispatch records',
    chamber: 'Chamber',
    count: 'Count',
    oldest: 'Oldest in hours',
    empty: 'Nothing is waiting',
    emptyHint: 'Everything recorded has been approved or rejected.',
    backlog: 'Awaiting a decision',
  },
  backups: {
    title: 'Backups',
    sub: 'A copy of the database: on demand, and one every night.',
    take: 'Take a copy now',
    taking: 'Taking the copy…',
    nightly: 'The nightly copy',
    nightlyHint:
      'A copy is taken automatically once a night, after 02:00. If the machine is off at that hour it is taken when it starts. The last 30 nights are kept.',
    list: 'Copies',
    when: 'When',
    kind: 'Kind',
    kindOf: { manual: 'On demand', nightly: 'Nightly' },
    size: 'Size',
    state: 'State',
    statusOf: { running: 'Writing', done: 'Done', failed: 'Failed' },
    download: 'Download',
    empty: 'No copy yet. Take one now.',
    failed: 'Could not read the copies',
    health: 'How the copies are doing',
    healthNeedsServer: 'The state of the copies comes from the server, so it is not part of the demo.',
    lastCopy: 'Last copy',
    lastFailed: 'The last run failed: {{why}}',
    secondCopy: 'Second copy',
    lastCheck: 'Restore check',
    hours_one: '{{count}} hour',
    hours_other: '{{count}} hours',
    never: 'never',
    copyOk: 'on another disk',
    copySameDisk: 'written, but on the same disk',
    copyOff: 'not set up',
    copyProblem: 'missing',
    drill: 'Test the restore',
    drilling: 'Testing the restore…',
    drillPassed: 'The copy came back whole: every table compared and matched.',
    drillFailed: 'The copy did not come back whole.',
    drillKept: 'The scratch database was left behind and has to be dropped by hand.',
    drillNoCopy: 'There is no finished copy to test yet. Take a copy first, then test it.',
    drillBusy: 'A copy is being written right now. Wait for it to finish, then test.',
    drillNoTool: 'The restore tool is not on this machine. Set the psql path the same way as pg_dump.',
    checkNever: 'never run',
    checkPassed: 'passed',
    checkFailed: 'failed',
    checkCounts: '{{tables}} tables · {{rows}} rows',
    checkTables: 'Tables that differed: {{tables}}',
  },
  counts: {
    title: 'Stock count',
    sub: 'Count what is in the chamber; the system works out the difference and settles it with a clear reason.',
    filter: 'Status',
    allStatuses: 'All statuses',
    list: 'Counts',
    empty: 'No counts yet. Open one above.',
    pagerState: 'Page {{page}} of {{pages}} · {{total}} counts',
    status: { draft: 'Open', closed: 'Closed' },
    col: {
      chamber: 'Chamber',
      opened: 'Opened',
      by: 'Opened by',
      lines: 'Items',
      counted: 'Counted',
      differences: 'Differences',
      status: 'Status',
      item: 'Item',
      expiry: 'Expiry',
      book: 'Book',
      countedQty: 'Counted',
      diff: 'Difference',
    },
    new: {
      title: 'New count',
      chamber: 'Chamber',
      pick: 'Pick a chamber',
      note: 'Note (optional)',
      open: 'Open the count',
      hint: 'Opening copies the book balance of every item in the chamber. One open count per chamber.',
    },
    detail: {
      title: 'Count of {{chamber}}',
      sub: '{{status}} · opened {{opened}} by {{by}}',
      back: 'Back',
      lines: 'Count lines',
      refresh: 'Refresh the items',
      net: 'Net difference',
      stale: 'The book moved on {{count}} items after this count opened. Refresh before closing.',
      moved: 'book moved',
      close: 'Close the count',
      cancel: 'Cancel the count',
      closedLine: 'Closed by {{by}} on {{at}}.',
    },
    close: {
      title: 'Close the count',
      body: '{{differences}} differences become adjustment movements with the reason "جرد فعلي", and the book ends up matching what was counted. Net difference {{net}}. Closing cannot be undone.',
      note: 'Reason or note written on the movements (optional)',
      confirm: 'Close and settle',
    },
    cancel: {
      title: 'Cancel the count',
      body: 'This open count is deleted and leaves no trace in the balances. The numbers already typed are lost.',
      confirm: 'Delete the count',
    },
  },
  users: {
    title: 'Users and permissions',
    pagerState: 'Page {{page}} of {{pages}} · {{total}} accounts',
    sub_one: '{{count}} account',
    sub_other: '{{count}} accounts',
    subZero: 'No accounts yet',
    search: 'Search by name or username',
    filterAll: 'All roles',
    add: 'Add user',
    col: {
      user: 'User',
      role: 'Role',
      chambers: 'Chambers',
      status: 'Status',
      activity: 'Last activity',
      actions: 'Actions',
    },
    active: 'Active',
    inactive: 'Deactivated',
    lockedUntil: 'Locked until {{time}}',
    allChambers: 'All chambers',
    never: 'Never signed in',
    edit: 'Edit',
    reset: 'Password',
    deactivate: 'Deactivate',
    reactivate: 'Reactivate',
    selectHint: 'Pick a user to see their details.',
    empty: 'No matching users',
    emptyHint: 'Change the search, or add an account.',
    error: 'Could not load the users',
    form: {
      addTitle: 'New user',
      editTitle: 'Edit user',
      fullName: 'Full name',
      username: 'Username',
      usernameHint: 'Lowercase letters, digits, dot and dash, 3 to 40 characters',
      role: 'Role',
      chambers: 'Allowed chambers',
      chambersHint: 'Chambers apply to a storekeeper only; an admin and a viewer see every chamber.',
      create: 'Create the account',
      save: 'Save changes',
    },
    resetDialog: {
      title: 'New password for {{username}}',
      body: 'Every session it has open ends now, and it will be asked to choose its own on the next sign-in.',
      how: 'How should the password be set?',
      generate: 'Generate one',
      typed: 'I will type it',
      password: 'The password you will hand over',
      hint: 'At least ten characters, not the username, not one of the common ones.',
      confirm: 'Set the password',
    },
    temp: {
      title: 'Temporary password',
      body: 'Shown once. Hand it over and ask them to change it on first sign-in.',
      dismiss: 'Done, hide it',
    },
    off: {
      title: 'Deactivate the account',
      body: 'Access ends at once and the sessions are revoked. The reason goes to the audit log.',
      reason: 'Reason',
      confirm: 'Deactivate',
    },
    activity: {
      title: 'Activity',
      movements: 'Recorded movements',
      approvals: 'Approval decisions',
      lastLogin: 'Last sign-in',
    },
    matrix: {
      title: 'Roles and permissions',
      intro: 'Permissions are a fixed matrix in the code. They are not switched on per user.',
      note: 'There is no per-user permission toggle. To change what someone can do, change their role or deactivate the account.',
      admin: 'Everything: chambers and items, permits, approvals, users, settings, the import and the backup.',
      storekeeper: 'Records dispatch permits and sees only the chambers assigned to them, and exports those. Cannot see other chambers, approve or reject.',
      viewer: 'Reads every chamber and exports, changes nothing.',
    },
  },
  settings: {
    title: 'Settings',
    sub_one: '{{count}} setting · every change is recorded against your name',
    sub_other: '{{count}} settings · every change is recorded against your name',
    save: 'Save',
    saved: 'Saved',
    saveAll: 'Save changes',
    saving: 'Saving…',
    saveBar: 'Save the settings changes',
    allSaved: 'Everything is saved',
    savedCount_one: 'Saved 1 setting',
    savedCount_other: 'Saved {{count}} settings',
    unsaved_one: '1 unsaved change',
    unsaved_other: '{{count}} unsaved changes',
    unsavedMark: 'Unsaved',
    badNumber: 'Enter a number',
    locked: 'Locked',
    updatedBy: 'Last changed by {{name}}',
    empty: 'No settings',
    error: 'Could not load the settings',
    colState: 'State',
  },
  queue: {
    title: 'Approval queue',
    sub: '{{count}} waiting, oldest {{hours}}h',
    subEmpty: 'Nothing is waiting',
    col: {
      permit: 'Permit',
      date: 'Date',
      destination: 'Destination',
      items: 'Items',
      cartons: 'Cartons',
      waiting: 'Waiting',
      state: 'State',
    },
    detail: 'Selected permit',
    selectHint: 'Pick a permit to see its lines and decide it.',
    approve: 'Approve',
    reject: 'Reject',
    approveSelected: 'Approve selected',
    selectAll: 'Select all',
    loading: 'Loading the queue…',
    empty: 'No permits are waiting',
    emptyHint: 'Everything the storekeepers recorded has been approved or rejected.',
    error: 'Could not load the queue',
  },
}

const arPhase6 = {
  manual: {
    title: 'الحركات اليدوية',
    pagerState: 'صفحة {{page}} من {{pages}} · {{total}} حركة',
    sub: 'رصيد افتتاحي، مرتجع، تسوية، وعكس حركة',
    action: { opening: 'رصيد افتتاحي', return: 'مرتجع', adjustment: 'تسوية', reverse: 'عكس حركة' },
    ledger: 'آخر الحركات',
    filterItem: 'الصنف',
    allItems: 'كل الأصناف',
    filterExpiry: 'تاريخ الصلاحية',
    ledgerEmpty: 'لا توجد حركات بعد.',
    error: 'تعذر تحميل الحركات',
    col: {
      date: 'التاريخ',
      type: 'النوع',
      item: 'الصنف',
      chamber: 'العنبر',
      cartons: 'الكراتين',
      permit: 'الإذن',
      reason: 'السبب',
    },
    type: {
      inflow: 'وارد',
      outflow: 'صادر',
      return: 'مرتجع',
      adjustment: 'تسوية',
      adjustmentIn: 'تسوية وارد',
      adjustmentOut: 'تسوية صادر',
      reversal: 'عكس',
      opening: 'رصيد افتتاحي',
    },
    filterType: 'النوع',
    allTypes: 'كل الأنواع',
    printLedger: 'طباعة',
    exportLedger: 'إكسل — السجل',
    exportProblem: 'تعذّر تنزيل الملف: {{message}}',
    printFilters: 'الصنف: {{item}} · الصلاحية: {{expiry}} · النوع: {{types}}',
    noPermit: 'بدون إذن',
    permitFromFile: 'من الملف',
    chamberShort: 'عنبر {{code}}',
    missing: 'أكمل الحقول المطلوبة أولاً.',
    done: 'تم التسجيل.',
    needBatch: 'لا توجد دفعات فيها مخزون الآن.',
    reverseAction: 'عكس',
    printPermit: 'طباعة الإذن',
    printEn: 'English',
    printReceipt: 'إذن استلام',
    printLang: 'لغة الطباعة',
    'printLang.ar': 'عربي',
    'printLang.en': 'English',
    printFailed: 'تعذر تجهيز ملف الإذن. جرّب مرة أخرى.',
    printNoBrowser: 'الطباعة تحتاج متصفح Chrome أو Edge على الجهاز اللي شغّال عليه النظام. ثبّته، أو حدّد مساره في ملف .env باسم CHROME_BIN.',
    printRenderFailed: 'المتصفح موجود لكن الإذن ما خرجش. جرّب تاني، ولو كرر ابعت لنا آخر سطر في نافذة الأوامر.',
    notReversible: 'لا يُعكس',
    opening: {
      chamber: 'العنبر',
      item: 'الصنف',
      production: 'تاريخ الإنتاج',
      cartons: 'الكراتين المعدودة',
      countedBy: 'العدّ بواسطة',
      note: 'ملاحظة',
      submit: 'تسجيل الرصيد الافتتاحي',
      help: 'الرصيد الافتتاحي ينشئ دفعة جديدة بتاريخ الإنتاج هذا.',
    },
    returnForm: {
      batch: 'الدفعة',
      qty: 'الكراتين',
      date: 'تاريخ الحركة',
      note: 'ملاحظة',
      submit: 'تسجيل المرتجع',
      help: 'المرتجع يعيد كراتين إلى الدفعة نفسها.',
    },
    adjustmentForm: {
      batch: 'الدفعة',
      delta: 'الفرق بالكراتين',
      reason: 'السبب',
      date: 'تاريخ الحركة',
      submit: 'تسجيل التسوية',
      help: 'اكتب الفرق بالسالب للنقص وبالموجب للزيادة.',
    },
    reverseForm: {
      pick: 'اختر حركة من القائمة لعكسها.',
      reason: 'سبب العكس',
      submit: 'عكس الحركة',
      help: 'العكس يسجّل حركة معاكسة ولا يحذف الأصل.',
    },
  },
  admin: { queue: { item: 'الصنف', receiver: 'المستلم', storekeeper: 'أمين المخزن' } },
  queue: { state: { pending: 'بانتظار' } },
  nav: { chambers: 'العنابر', movements: 'الحركات اليدوية' },
  chambers: {
    title: 'العنابر',
    sub_zero: 'لا عنابر بعد',
    none: { title: 'لا توجد عنابر بعد', body: 'أضف أول عنبر بالزر «إضافة عنبر» ثم أضف الأصناف.' },
    sub_one: 'عنبر واحد · {{holding}} فيها مخزون',
    sub_two: 'عنبران · {{holding}} فيها مخزون',
    sub_few: '{{count}} عنابر · {{holding}} فيها مخزون',
    sub_many: '{{count}} عنبراً · {{holding}} فيها مخزون',
    sub_other: '{{count}} عنبر · {{holding}} فيها مخزون',
    add: 'إضافة عنبر',
    error: 'تعذر تحميل العنابر',
    pick: 'اختر عنبراً لترى ما بداخله',
    col: {
      code: 'العنبر',
      name: 'الاسم',
      items: 'الأصناف',
      cartons: 'الكراتين',
      batches: 'الدفعات',
      freshness: 'الصلاحية',
      state: 'الحالة',
      item: 'الصنف',
      nearest: 'أقرب انتهاء',
      actions: 'إجراءات',
    },
    state: { active: 'نشط', stopped: 'موقوف' },
    empty: { short: 'فارغ', body: 'لا يوجد مخزون في هذا العنبر الآن.' },
    form: { code: 'الرمز', name: 'الاسم', save: 'حفظ' },
    movements: 'آخر الحركات',
    movementsEmpty: 'لا حركات على هذا العنبر.',
    adjust: {
      action: 'تسوية',
      batch: 'الدفعة',
      delta: 'الفرق بالكراتين',
      reason: 'السبب',
      submit: 'تسجيل التسوية',
      help: 'التسوية تصحّح رصيد دفعة واحدة بسبب موثّق، وتُسجَّل في سجل الحركات.',
      missing: 'اختر الدفعة واكتب الفرق والسبب.',
      noBatch: 'لا توجد دفعة لهذا الصنف فيها مخزون الآن.',
    },
    itemEdit: { action: 'تعديل الصنف', soon: 'تعديل الصنف يأتي مع شاشة الأصناف.' },
    reverseAction: 'عكس',
    reverseHelp: 'العكس يسجّل حركة معاكسة ويشير إلى الأصل، ولا يحذف شيئاً.',
    reverseReason: 'سبب العكس',
    reverseSubmit: 'عكس الحركة',
    permit: 'إذن {{no}}',
    noPermit: 'بدون إذن',
    rename: 'تعديل الاسم',
    stop: { action: 'إيقاف العنبر', body: 'سيتوقف ظهور العنبر للصرف، والمخزون الموجود فيه لا يُمس.' },
    start: { action: 'إعادة تفعيل', body: 'سيعود العنبر ظاهراً للصرف.' },
  },
  settings: { label: { companyName: 'اسم الشركة', cartonThreshold: 'حد الموافقة (كراتين)' } },
  common: { errorServer: 'تعذر قراءة رد الخادم.' },
  app: { short: 'الإسلامية 1' },
  audit: {
    action: {
      loginSucceeded: 'دخول',
      loginFailed: 'محاولة دخول فاشلة',
      sessionReuse: 'استخدام مكرر لرمز جلسة',
      logout: 'خروج',
      logoutAll: 'خروج من كل الأجهزة',
      passwordChanged: 'تغيير كلمة المرور',
      movementInflow: 'وارد',
      movementOutflow: 'صادر',
      movementReturn: 'مرتجع',
      movementAdjustment: 'تسوية',
      movementReversed: 'إلغاء حركة',
      batchCreated: 'إنشاء دفعة',
      categoryCreated: 'إضافة تصنيف',
      categoryUpdated: 'تعديل تصنيف',
      openingPosted: 'ترحيل رصيد افتتاحي',
      importCommitted: 'ترحيل استيراد',
      importUndone: 'تراجع عن استيراد',
      importNegativeResolved: 'تسوية دفعة سالبة من الشيت',
      importNegativeAbsent: 'دفعة سالبة غير موجودة في الشيت',
      itemCreated: 'إضافة صنف',
      itemUpdated: 'تعديل صنف',
      itemShelfLife: 'إضافة صلاحية لصنف',
      permitSubmitted: 'تقديم إذن',
      permitCreated: 'تسجيل إذن',
      permitApproved: 'اعتماد إذن',
      permitRejected: 'رفض إذن',
      permitNoteChanged: 'تعديل ملاحظة إذن',
      permitLineAdded: 'إضافة بند لإذن',
      permitConflict: 'تعارض في إذن',
      settingUpdated: 'تعديل إعداد',
      approvalRulesUpdated: 'تعديل قواعد الموافقة',
      submissionCreated: 'تسجيل صرف',
      submissionApproved: 'اعتماد صرف',
      submissionRejected: 'رفض صرف',
      submissionAutoApproved: 'اعتماد تلقائي لصرف',
      submissionConflict: 'تعارض في صرف',
      submissionConflictRejected: 'رفض صرف لتعارض',
      submissionBulkApproved: 'اعتماد صرف جماعي',
      submissionBulkRejected: 'رفض صرف جماعي',
      userCreated: 'إضافة مستخدم',
      userUpdated: 'تعديل مستخدم',
      userPasswordReset: 'إعادة تعيين كلمة مرور',
      userDeactivated: 'إيقاف حساب',
      userReactivated: 'إعادة تفعيل حساب',
      warehouseCreated: 'إضافة عنبر',
      warehouseUpdated: 'تعديل عنبر',
    },
    entity: { movement: 'حركة', user: 'مستخدم', setting: 'إعداد', permit: 'إذن', batch: 'دفعة', item: 'صنف', category: 'تصنيف', warehouse: 'عنبر', import_run: 'عملية استيراد', submission: 'صرف', auth: 'جلسة' },
  },
}
const enPhase6 = {
  manual: {
    title: 'Manual movements',
    pagerState: 'Page {{page}} of {{pages}} · {{total}} movements',
    sub: 'Opening balance, return, adjustment, and reversing a wrong movement',
    action: { opening: 'Opening balance', return: 'Return', adjustment: 'Adjustment', reverse: 'Reverse a movement' },
    ledger: 'Recent movements',
    filterItem: 'Item',
    allItems: 'All items',
    filterExpiry: 'Expiry date',
    ledgerEmpty: 'No movements yet.',
    error: 'Movements could not be loaded',
    col: {
      date: 'Date',
      type: 'Type',
      item: 'Item',
      chamber: 'Chamber',
      cartons: 'Cartons',
      permit: 'Permit',
      reason: 'Reason',
    },
    type: {
      inflow: 'Inflow',
      outflow: 'Outflow',
      return: 'Return',
      adjustment: 'Adjustment',
      adjustmentIn: 'Adjustment in',
      adjustmentOut: 'Adjustment out',
      reversal: 'Reversal',
      opening: 'Opening balance',
    },
    filterType: 'Type',
    allTypes: 'All types',
    printLedger: 'Print',
    exportLedger: 'Excel — the ledger',
    exportProblem: 'The file could not be downloaded: {{message}}',
    printFilters: 'Item: {{item}} · Expiry: {{expiry}} · Type: {{types}}',
    noPermit: 'No permit',
    permitFromFile: 'From the file',
    chamberShort: 'Chamber {{code}}',
    missing: 'Fill the required fields first.',
    done: 'Recorded.',
    needBatch: 'No batch holds stock right now.',
    reverseAction: 'Reverse',
    printPermit: 'Print permit',
    printEn: 'English',
    printReceipt: 'Goods received note',
    printLang: 'Print language',
    'printLang.ar': 'عربي',
    'printLang.en': 'English',
    printFailed: 'The permit file could not be prepared. Try again.',
    printNoBrowser: 'Printing needs Chrome or Edge on the machine running the system. Install one, or point CHROME_BIN in .env at it.',
    printRenderFailed: 'The browser is there but the permit did not come out. Try again, and send us the last line in the command window if it repeats.',
    notReversible: 'Not reversible',
    opening: {
      chamber: 'Chamber',
      item: 'Item',
      production: 'Production date',
      cartons: 'Counted cartons',
      countedBy: 'Counted by',
      note: 'Note',
      submit: 'Record the opening balance',
      help: 'The opening balance creates a new batch with this production date.',
    },
    returnForm: {
      batch: 'Batch',
      qty: 'Cartons',
      date: 'Movement date',
      note: 'Note',
      submit: 'Record the return',
      help: 'A return puts cartons back into the same batch.',
    },
    adjustmentForm: {
      batch: 'Batch',
      delta: 'Difference in cartons',
      reason: 'Reason',
      date: 'Movement date',
      submit: 'Record the adjustment',
      help: 'Write the difference negative for a shortage and positive for a surplus.',
    },
    reverseForm: {
      pick: 'Pick a movement from the list to reverse it.',
      reason: 'Reason for reversing',
      submit: 'Reverse the movement',
      help: 'A reversal records the opposite movement; it never deletes the original.',
    },
  },
  admin: { queue: { item: 'Item', receiver: 'Receiver', storekeeper: 'Storekeeper' } },
  queue: { state: { pending: 'Pending' } },
  nav: { chambers: 'Chambers', movements: 'Manual movements' },
  chambers: {
    title: 'Chambers',
    sub_zero: 'No chambers yet',
    none: { title: 'No chambers yet', body: 'Add the first chamber with the Add chamber button, then add items.' },
    sub_one: '{{count}} chamber · {{holding}} holding stock',
    sub_other: '{{count}} chambers · {{holding}} holding stock',
    add: 'Add chamber',
    error: 'Chambers could not be loaded',
    pick: 'Pick a chamber to see what is inside it',
    col: {
      code: 'Chamber',
      name: 'Name',
      items: 'Items',
      cartons: 'Cartons',
      batches: 'Batches',
      freshness: 'Freshness',
      state: 'State',
      item: 'Item',
      nearest: 'Nearest expiry',
      actions: 'Actions',
    },
    state: { active: 'Active', stopped: 'Stopped' },
    empty: { short: 'Empty', body: 'This chamber holds nothing right now.' },
    form: { code: 'Code', name: 'Name', save: 'Save' },
    movements: 'Recent movements',
    movementsEmpty: 'No movements on this chamber.',
    adjust: {
      action: 'Adjust',
      batch: 'Batch',
      delta: 'Difference in cartons',
      reason: 'Reason',
      submit: 'Record the adjustment',
      help: 'An adjustment corrects one batch balance for a documented reason, and is recorded in the ledger.',
      missing: 'Pick the batch, then give the difference and the reason.',
      noBatch: 'No batch of this item holds stock right now.',
    },
    itemEdit: { action: 'Edit item', soon: 'Editing an item arrives with the items screen.' },
    reverseAction: 'Reverse',
    reverseHelp: 'A reversal records the opposite movement and points at the original; it deletes nothing.',
    reverseReason: 'Reason for reversing',
    reverseSubmit: 'Reverse the movement',
    permit: 'Permit {{no}}',
    noPermit: 'No permit',
    rename: 'Rename',
    stop: { action: 'Stop chamber', body: 'The chamber stops appearing for dispatch. The stock inside it is not touched.' },
    start: { action: 'Reactivate', body: 'The chamber appears for dispatch again.' },
  },
  settings: { label: { companyName: 'Company name', cartonThreshold: 'Approval threshold (cartons)' } },
  common: { errorServer: "The server's reply could not be read." },
  app: { short: 'Al-Islamiya 1' },
  audit: {
    action: {
      loginSucceeded: 'Signed in',
      loginFailed: 'Failed sign-in',
      sessionReuse: 'Rejected a reused session token',
      logout: 'Signed out',
      logoutAll: 'Signed out everywhere',
      passwordChanged: 'Changed a password',
      movementInflow: 'Inflow',
      movementOutflow: 'Outflow',
      movementReturn: 'Return',
      movementAdjustment: 'Adjustment',
      movementReversed: 'Reversed a movement',
      batchCreated: 'Created a batch',
      categoryCreated: 'Added a category',
      categoryUpdated: 'Edited a category',
      openingPosted: 'Posted an opening balance',
      importCommitted: 'Committed an import',
      importUndone: 'Undid an import',
      importNegativeResolved: 'Settled a negative batch from the sheet',
      importNegativeAbsent: 'Negative batch not in the sheet',
      itemCreated: 'Added an item',
      itemUpdated: 'Edited an item',
      itemShelfLife: 'Added a shelf life to an item',
      permitSubmitted: 'Submitted a permit',
      permitCreated: 'Recorded a permit',
      permitApproved: 'Approved a permit',
      permitRejected: 'Rejected a permit',
      permitNoteChanged: 'Changed a permit note',
      permitLineAdded: 'Added a permit line',
      permitConflict: 'Permit conflict',
      settingUpdated: 'Changed a setting',
      approvalRulesUpdated: 'Changed the approval rules',
      submissionCreated: 'Recorded a dispatch',
      submissionApproved: 'Approved a dispatch',
      submissionRejected: 'Rejected a dispatch',
      submissionAutoApproved: 'Auto-approved a dispatch',
      submissionConflict: 'Dispatch conflict',
      submissionConflictRejected: 'Rejected a conflicting dispatch',
      submissionBulkApproved: 'Approved dispatches in bulk',
      submissionBulkRejected: 'Rejected dispatches in bulk',
      userCreated: 'Added a user',
      userUpdated: 'Edited a user',
      userPasswordReset: 'Reset a password',
      userDeactivated: 'Deactivated an account',
      userReactivated: 'Reactivated an account',
      warehouseCreated: 'Added a chamber',
      warehouseUpdated: 'Edited a chamber',
    },
    entity: { movement: 'Movement', user: 'User', setting: 'Setting', permit: 'Permit', batch: 'Batch', item: 'Item', category: 'Category', warehouse: 'Chamber', import_run: 'Import run', submission: 'Dispatch', auth: 'Session' },
  },
}


/** الأصناف: the item list, and the one place a shelf life changes. */
const arItems = {
  nav: { items: 'الأصناف' },
  items: {
    title: 'الأصناف',
    pagerState: 'صفحة {{page}} من {{pages}} · {{total}} صنف',
    sub_one: 'صنف واحد',
    sub_two: 'صنفان',
    sub_few: '{{count}} أصناف',
    sub_many: '{{count}} صنفاً',
    sub_other: '{{count}} صنف',
    subEmpty: 'لا أصناف بعد',
    search: 'بحث',
    searchPlaceholder: 'الاسم أو الكود',
    category: 'التصنيف',
    allCategories: 'كل التصنيفات',
    col: { item: 'الصنف', code: 'الكود', category: 'التصنيف', shelfLife: 'الصلاحية', state: 'الحالة', action: 'إجراء' },
    open: 'فتح الصنف',
    months_one: 'شهر واحد',
    months_two: 'شهران',
    months_few: '{{count}} شهور',
    months_many: '{{count}} شهراً',
    months_other: '{{count}} شهر',
    monthsNone: 'بلا صلاحية',
    state: { active: 'نشط', stopped: 'موقوف' },
    add: 'صنف جديد',
    edit: 'تعديل',
    createTitle: 'صنف جديد',
    pick: 'اختر صنفاً من القائمة لتعديله.',
    readOnly: 'عرض فقط: التعديل يحتاج صلاحية إدارة البيانات الأساسية.',
    empty: { title: 'لا أصناف', body: 'أضف صنفاً بالزر «صنف جديد»، أو غيّر البحث والتصنيف.' },
    error: 'تعذّر تحميل الأصناف.',
    form: {
      code: 'الكود',
      codeHelp: 'حروف إنجليزية كبيرة وأرقام وشرطة، مثل CHK-07',
      nameAr: 'الاسم بالعربية',
      nameEn: 'الاسم بالإنجليزية (اختياري)',
      category: 'التصنيف',
      minQty: 'الحد الأدنى للتنبيه (كرتونة)',
      minQtyHint: 'لو كمية الصنف في عنبر وصلت لهذا الرقم أو أقل، يظهر تنبيه في الجرس. سيبه فاضي لو مش عايز متابعة الصنف.',
      save: 'حفظ',
      create: 'إضافة الصنف',
    },
    shelf: {
      title: 'الصلاحية',
      current: 'الصلاحية السارية: {{months}} من {{from}}',
      none: 'لا صلاحية مسجلة لهذا الصنف بعد.',
      months: 'الصلاحية بالأشهر',
      effectiveFrom: 'سارية من',
      reason: 'سبب التغيير',
      help: 'تغيير الصلاحية لا يمس الدفعات الموجودة: يُضاف إصدار جديد يسري من التاريخ الذي تحدده، وكل دفعة تحتفظ بأشهرها.',
      history: 'الإصدارات السابقة',
    },
    reasonNeeded: 'اكتب سبب تغيير الصلاحية.',
    badCode: 'الكود يقبل حروفاً إنجليزية كبيرة وأرقاماً وشرطة فقط.',
    badName: 'اكتب اسم الصنف.',
    badCategory: 'اختر تصنيفاً.',
    badMonths: 'الصلاحية بين شهر و60 شهراً.',
    badMin: 'الحد الأدنى رقم صحيح صفر أو أكبر.',
    saved: 'تم الحفظ.',
    created: 'تم إضافة الصنف {{name}}.',
    nothing: 'لا تغيير للحفظ.',
  },
}

const enItems = {
  nav: { items: 'Items' },
  items: {
    title: 'Items',
    sub_one: '{{count}} item',
    sub_other: '{{count}} items',
    subEmpty: 'No items yet',
    search: 'Search',
    searchPlaceholder: 'Name or code',
    category: 'Category',
    allCategories: 'All categories',
    col: { item: 'Item', code: 'Code', category: 'Category', shelfLife: 'Shelf life', state: 'State', action: 'Action' },
    open: 'Open item',
    months_one: '{{count}} month',
    months_other: '{{count}} months',
    monthsNone: 'No shelf life',
    state: { active: 'Active', stopped: 'Stopped' },
    add: 'New item',
    edit: 'Edit',
    createTitle: 'New item',
    pick: 'Pick an item from the list to edit it.',
    readOnly: 'Read only: editing needs the master data permission.',
    empty: { title: 'No matching items', body: 'Try another name or another category.' },
    error: 'The item list could not be loaded.',
    pagerState: 'Page {{page}} of {{pages}} · {{total}} items',
    form: {
      code: 'Code',
      codeHelp: 'Uppercase letters, digits and a dash, such as CHK-07',
      nameAr: 'Name in Arabic',
      nameEn: 'Name in English (optional)',
      category: 'Category',
      minQty: 'Warning minimum (cartons)',
      minQtyHint: 'When a chamber holds this much of the item or less, the bell shows a warning. Leave it empty to stop watching the item.',
      save: 'Save',
      create: 'Add the item',
    },
    shelf: {
      title: 'Shelf life',
      current: 'In force: {{months}} from {{from}}',
      none: 'No shelf life recorded for this item yet.',
      months: 'Shelf life in months',
      effectiveFrom: 'Effective from',
      reason: 'Reason for the change',
      help: 'A shelf-life change never touches a batch that already exists: a new version starts from the date you set, and every batch keeps the months it was made with.',
      history: 'Earlier versions',
    },
    reasonNeeded: 'Give the reason for the shelf-life change.',
    badCode: 'The code takes uppercase letters, digits and a dash only.',
    badName: 'Enter the item name.',
    badCategory: 'Pick a category.',
    badMonths: 'Shelf life is between 1 and 60 months.',
    badMin: 'The minimum is a whole number, zero or more.',
    saved: 'Saved.',
    created: 'Item {{name}} added.',
    nothing: 'Nothing to save.',
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arPhase6)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enPhase6)
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arPhase5)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enPhase5)

/** الأذون: the permit document, a header and its lines. */
const arPermits = {
  nav: { permits: 'الأذون' },
  pager: { label: 'التنقل بين الصفحات', prev: 'السابق', next: 'التالي' },
  permits: {
    note: {
      label: 'ملاحظة على الإذن',
      placeholder: 'اكتب ملاحظة تبقى مع الإذن',
      notPrinted: 'الملاحظة لا تُطبع على الورقة.',
      save: 'حفظ الملاحظة',
      saved: 'تم حفظ الملاحظة',
      empty: 'لا توجد ملاحظة',
    },
    rejection: {
      title: 'سبب الرفض',
      none: 'لم يُكتب سبب',
      by: 'رفضه {{name}}',
    },
    title: 'الأذون',
    sub: '{{count}} إذن',
    add: 'إذن جديد',
    search: 'بحث',
      searchPlaceholder: 'رقم الإذن أو رقم إذن العبور',
      lineProduced: 'إنتاج {{date}}',
      lineExpires: 'انتهاء {{date}}',
      lineBy: 'سجّلها {{name}}',
      matchedPermit: 'طابق رقم الإذن',
      matchedPass: 'طابق رقم إذن العبور: {{no}}',
    error: 'تعذّر تحميل الأذون.',
    empty: { title: 'لا أذون', body: 'أنشئ أول إذن بالزر «إذن جديد»، أو جرّب رقماً آخر.' },
    pick: 'اختر إذناً من القائمة لعرض سطوره.',
    col: {
      number: 'رقم الإذن',
      date: 'التاريخ',
      direction: 'الاتجاه',
      lines: 'السطور',
      lineCount_one: 'سطر واحد',
      lineCount_two: 'سطران',
      lineCount_few: '{{count}} سطور',
      lineCount_many: '{{count}} سطراً',
      lineCount_other: '{{count}} سطر',
      // Arabic needs a zero form of its own: without it a draft with no lines
      // fell back to the English "0 lines" inside the Arabic screen.
      lineCount_zero: 'بدون سطور',
      qty: 'الكمية',
      status: 'الحالة',
      storekeeper: 'أمين المخزن',
      receiver: 'المستلم',
      chamber: 'العنبر',
      item: 'الصنف',
      batch: 'الدفعة',
      production: 'الإنتاج',
      expiry: 'الانتهاء',
      remove: 'حذف',
    },
    status: {
      draft: 'مسودة',
      pending: 'في الانتظار',
      approved: 'معتمد',
      rejected: 'مرفوض',
      conflict: 'يحتاج قراراً',
    },
    direction: {
      inflow: 'وارد',
      outflow: 'صادر',
      return: 'مرتجع',
      adjustment: 'تسوية',
      reversal: 'عكس',
    },
    createTitle: 'إذن جديد',
    form: { date: 'تاريخ الإذن', receiver: 'المستلم', create: 'إنشاء الإذن', addLine: 'إضافة السطر' },
    addLine: 'إضافة سطر',
    pickBatch: 'اختر الدفعة',
    /* سطر الصادر: يختار الصنف أولًا، فيرى العنابر اللي فيها منه والكمية في كل واحد. */
    pager: {
      label: 'التنقل بين الصفحات',
      prev: 'السابق',
      next: 'التالي',
      state: 'صفحة {{page}} من {{pages}} · {{total}} إذن',
    },
    pickItem: 'الصنف المطلوب',
    pickItemHint: 'اختر صنفًا من الموجود',
    pickItemHintIn: 'اختر أي صنف — الوارد هو الذي يضيف الرصيد',
    noChambersForItem: 'هذا الصنف ليس في أي عنبر بعد، فلا توجد دفعة يضاف عليها. أضف دفعة له أولًا ثم يعود هنا.',
    available: 'المتاح',
    removeLine: 'حذف السطر',
    lineRemoved: 'أُزيل السطر.',
    committedOnLine: 'منه {{committed}} على سطور هذا الإذن، والمتبقي هو ما يظهر هنا.',
    lineMoved: 'هذا السطر صار حركة مخزنية، فلا يُحذف. اعكس الحركة بدل ذلك.',
    print: 'طباعة الإذن',
    printEn: 'طباعة نسخة إنجليزية',
    send: 'إرسال للاعتماد',
    sent: 'أُرسل الإذن للاعتماد.',
    nothingToSend: 'أضف سطراً واحداً على الأقل قبل الإرسال.',
    noBatches: 'لا توجد دفعات برصيد بعد. استورد ملف المخزون أو أضف دفعة أولًا.',
    batchesFailed: 'تعذر تحميل الدفعات. أعد المحاولة.',
    badNumber: 'اكتب رقم الإذن.',
    badQty: 'الكمية يجب أن تكون أكبر من صفر.',
    lineDirectionMismatch: 'هذا الإذن {{header}}، ولا يصح عليه سطر {{line}}.',
    lineBeforeHeader: 'لا يمكن تأريخ سطر قبل تاريخ الإذن ({{date}}).',
    lineAdded: 'أُضيف السطر.',
    created: 'أُنشئ الإذن {{no}} كمسودة.',
    withOthers: 'ومعه {{names}}',
    alsoNamed: '(+ {{names}})',
    open: 'عرض',
    locked: 'الإذن لم يبقَ مسودة، فلا تُضاف إليه سطور.',
  },
}

const enPermits = {
  nav: { permits: 'Permits' },
  pager: { label: 'Pages', prev: 'Previous', next: 'Next' },
  permits: {
    note: {
      label: 'Permit note',
      placeholder: 'Write a note that stays with the permit',
      notPrinted: 'The note is not printed on the paper.',
      save: 'Save note',
      saved: 'Note saved',
      empty: 'No note',
    },
    rejection: {
      title: 'Reason for rejection',
      none: 'No reason was written',
      by: 'Rejected by {{name}}',
    },
    title: 'Permits',
    sub: '{{count}} permits',
    add: 'New permit',
    search: 'Search',
      searchPlaceholder: 'Permit number or pass number',
      lineProduced: 'Produced {{date}}',
      lineExpires: 'Expires {{date}}',
      lineBy: 'Recorded by {{name}}',
      matchedPermit: 'Matched the permit number',
      matchedPass: 'Matched the pass number: {{no}}',
    error: 'The permits could not be loaded.',
    empty: { title: 'No matching permits', body: 'Try another number.' },
    pick: 'Pick a permit from the list to see its lines.',
    col: {
      number: 'Permit no',
      date: 'Date',
      direction: 'Direction',
      lines: 'Lines',
      lineCount_one: '{{count}} line',
      lineCount_other: '{{count}} lines',
      lineCount_zero: 'No lines',
      qty: 'Quantity',
      status: 'Status',
      storekeeper: 'Storekeeper',
      receiver: 'Receiver',
      chamber: 'Chamber',
      item: 'Item',
      batch: 'Batch',
      production: 'Production',
      expiry: 'Expiry',
      remove: 'Remove',
    },
    status: {
      draft: 'Draft',
      pending: 'Pending',
      approved: 'Approved',
      rejected: 'Rejected',
      conflict: 'Needs a decision',
    },
    direction: {
      inflow: 'Inflow',
      outflow: 'Outflow',
      return: 'Return',
      adjustment: 'Adjustment',
      reversal: 'Reversal',
    },
    createTitle: 'New permit',
    form: { date: 'Permit date', receiver: 'Receiver', create: 'Create the permit', addLine: 'Add the line' },
    addLine: 'Add a line',
    pickBatch: 'Pick the batch',
    pager: {
      label: 'Pages',
      prev: 'Previous',
      next: 'Next',
      state: 'Page {{page}} of {{pages}} · {{total}} permits',
    },
    pickItem: 'The item',
    pickItemHint: 'Pick an item that has stock',
    pickItemHintIn: 'Pick any item: an inbound permit is what adds stock',
    noChambersForItem: 'No chamber holds this item yet, so there is no batch to add to. Create a batch for it first, then it appears here.',
    available: 'Available',
    removeLine: 'Remove line',
    lineRemoved: 'Line removed.',
    committedOnLine: '{{committed}} of it is already on this permit; what is left is what you see here.',
    lineMoved: 'That line already became a movement, so it cannot be deleted. Reverse the movement instead.',
    print: 'Print the permit',
    printEn: 'Print English copy',
    send: 'Send for approval',
    sent: 'The permit went for approval.',
    nothingToSend: 'Add at least one line before sending.',
    noBatches: 'No batch has stock yet. Import the stock file or add a batch first.',
    batchesFailed: 'The batches could not be loaded. Try again.',
    badNumber: 'Enter the permit number.',
    badQty: 'The quantity must be more than zero.',
    lineDirectionMismatch: 'This permit is {{header}}; a {{line}} line does not belong on it.',
    lineBeforeHeader: 'A line cannot be dated before the permit ({{date}}).',
    lineAdded: 'Line added.',
    created: 'Permit {{no}} created as a draft.',
    withOthers: 'with {{names}}',
    alsoNamed: '(+ {{names}})',
    open: 'Open',
    locked: 'The permit is no longer a draft, so it takes no new lines.',
  },
}


/** الدفعات: the stock as it sits, one row per batch. */
const arBatches = {
  nav: { batches: 'الدفعات' },
  batches: {
    title: 'الدفعات',
    pagerState: 'صفحة {{page}} من {{pages}} · {{total}} دفعة',
    sub_zero: 'لا دفعات بعد',
    sub_one: 'دفعة واحدة',
    sub_two: 'دفعتان',
    sub_few: '{{count}} دفعات',
    sub_many: '{{count}} دفعة',
    sub_other: '{{count}} دفعة',
    search: 'بحث',
    searchPlaceholder: 'الصنف أو العنبر',
    allBands: 'كل الصلاحيات',
    filterItem: 'الصنف',
    allItems: 'كل الأصناف',
    filterExpiry: 'تاريخ الصلاحية',
    clear: 'مسح الفلاتر',
    loadMore: 'المزيد',
    loadingMore: 'جارٍ التحميل…',
    movementsMore: 'المزيد من الحركات',
    error: 'تعذّر تحميل الدفعات.',
    empty: { title: 'لا دفعات', body: 'تُنشأ الدفعة بأول رصيد افتتاحي أو وارد. أو جرّب صنفاً أو صلاحية أخرى.' },
    pick: 'اختر دفعة من القائمة لعرض حركاتها.',
    open: 'عرض',
    shelfLife: 'الصلاحية عند الإنشاء',
    movements: 'حركات هذه الدفعة',
    movementsEmpty: 'لا حركات على هذه الدفعة.',
    movType: 'الحركة',
    movDate: 'التاريخ',
    movPermit: 'الإذن',
    movNoPermit: 'بدون إذن',
    col: {
      item: 'الصنف',
      chamber: 'العنبر',
      produced: 'الإنتاج',
      expires: 'الانتهاء',
      band: 'الصلاحية',
      qty: 'الكراتين',
    },
  },
}

const enBatches = {
  nav: { batches: 'Batches' },
  batches: {
    title: 'Batches',
    pagerState: 'Page {{page}} of {{pages}} · {{total}} batches',
    sub_one: '{{count}} batch',
    sub_other: '{{count}} batches',
    search: 'Search',
    searchPlaceholder: 'Item or chamber',
    allBands: 'All freshness states',
    filterItem: 'Item',
    allItems: 'All items',
    filterExpiry: 'Expiry date',
    clear: 'Clear filters',
    loadMore: 'Load more',
    loadingMore: 'Loading…',
    movementsMore: 'More movements',
    error: 'The batches could not be loaded.',
    empty: { title: 'No matching batches', body: 'Try another item or another freshness state.' },
    pick: 'Pick a batch from the list to see its movements.',
    open: 'Open',
    shelfLife: 'Shelf life at creation',
    movements: 'Movements on this batch',
    movementsEmpty: 'No movements on this batch.',
    movType: 'Movement',
    movDate: 'Date',
    movPermit: 'Permit',
    movNoPermit: 'No permit',
    col: {
      item: 'Item',
      chamber: 'Chamber',
      produced: 'Produced',
      expires: 'Expires',
      band: 'Freshness',
      qty: 'Cartons',
    },
  },
}


/** الاستيراد: preview first, then commit, and an undo for what one run wrote. */
const arImport = {
  nav: { import: 'الاستيراد' },
  import: {
    title: 'الاستيراد',
    sub: 'ملف الإكسل يُقرأ أولاً بلا كتابة، ثم يُنفَّذ مرة واحدة.',
    preview: 'قراءة الملف',
    help: 'اختر ملف .xlsx. القراءة لا تكتب شيئاً في النظام: تنظّف كل سطر وتقول ما وجدته، فتصحح الملف وتعيد القراءة كما تشاء.',
    file: 'الملف',
    read: 'اقرأ الملف',
    reading: 'جارٍ القراءة…',
    pickFile: 'اختر ملف .xlsx أولاً.',
    summary: 'ما وجدناه',
    count: { movements: 'حركات صالحة', rejected: 'سطور مرفوضة', batches: 'دفعات', permits: 'أذون' },
    checks: 'المطابقة',
    checks_one: 'فحص واحد',
    checks_two: 'فحصان',
    checks_few: '{{count}} فحوص',
    checks_many: '{{count}} فحصاً',
    checks_other: '{{count}} فحص',
    checksResult: 'الفحوص الناجحة: {{passedText}}. تحتاج نظرة: {{failedText}}.',
    pass: 'سليم',
    fail: 'يحتاج نظرة',
    check: { totals: 'مجموع كل عنبر يطابق حركاته', balances: 'لا دفعة برصيد سالب', permits: 'أرقام الأذون لا تتكرر', dates: 'التواريخ منطقية' },
    storekeepers: 'أمناء المخزن في الملف',
    storekeepersHelp: 'الأسماء كما وردت في الملف. من ليس له حساب يُربط بحسابه قبل التنفيذ.',
    commit: 'نفّذ الاستيراد',
    committed: 'تم الاستيراد.',
    undone: 'تم التراجع عن الاستيراد.',
    undo: 'تراجع',
    undoConfirm: 'التراجع يحذف كل ما أنشأه هذا الاستيراد ({{file}}) ولا يمس غيره. أنتقل؟',
    runs: 'عمليات الاستيراد',
    detail: {
      title: 'تفاصيل العملية',
      open: 'تفاصيل',
      close: 'إغلاق',
      sha: 'بصمة الملف',
      counts: 'ما كتبته العملية',
      rejectedMovements: 'حركات مرفوضة',
      rejectedBatches: 'دفعات مرفوضة',
      items: 'أصناف',
      checks: 'فحوص المطابقة',
      rejected: 'أسطر مرفوضة',
      issues: 'ملاحظات',
      none: 'لا شيء',
      kind: 'النوع',
      sheet: 'الورقة',
      row: 'السطر',
      reason: 'السبب',
      message: 'الملاحظة',
      kindValue: { movement: 'حركة', batch: 'دفعة', item: 'صنف' },
    },
    runsError: 'تعذّر تحميل عمليات الاستيراد.',
    runsEmpty: 'لا عمليات استيراد بعد.',
    pagerState: 'صفحة {{page}} من {{pages}} · {{total}} عملية استيراد',
    col: { file: 'الملف', when: 'الوقت', size: 'الحجم', status: 'الحالة', action: 'إجراء' },
    status: { preview: 'قراءة', committed: 'منفّذ', undone: 'متراجع عنه', failed: 'فشل' },
  },
}

const enImport = {
  nav: { import: 'Import' },
  import: {
    title: 'Import',
    sub: 'The workbook is read first without writing, then committed once.',
    preview: 'Read the file',
    help: 'Pick an .xlsx file. Reading writes nothing to the system: it cleans every row and reports what it found, so the file can be corrected and read again as often as needed.',
    file: 'File',
    read: 'Read the file',
    reading: 'Reading…',
    pickFile: 'Pick an .xlsx file first.',
    summary: 'What we found',
    count: { movements: 'Valid movements', rejected: 'Rejected rows', batches: 'Batches', permits: 'Permits' },
    checks: 'Reconciliation',
    checks_one: '{{count}} check',
    checks_other: '{{count}} checks',
    checksResult: '{{passedText}} passed. {{failedText}} need a look.',
    pass: 'Holds',
    fail: 'Needs a look',
    check: { totals: 'Every chamber total matches its movements', balances: 'No batch with a negative balance', permits: 'No permit number repeats', dates: 'The dates make sense' },
    storekeepers: 'Storekeepers in the file',
    storekeepersHelp: 'The names as the file writes them. One without an account is mapped to it before the commit.',
    commit: 'Run the import',
    committed: 'Imported.',
    undone: 'The import was undone.',
    undo: 'Undo',
    undoConfirm: 'Undo deletes everything this import created ({{file}}) and nothing else. Continue?',
    runs: 'Import runs',
    detail: {
      title: 'Run detail',
      open: 'Detail',
      close: 'Close',
      sha: 'File hash',
      counts: 'What this run wrote',
      rejectedMovements: 'Rejected movements',
      rejectedBatches: 'Rejected batches',
      items: 'Items',
      checks: 'Reconciliation checks',
      rejected: 'Rejected rows',
      issues: 'Issues',
      none: 'None',
      kind: 'Kind',
      sheet: 'Sheet',
      row: 'Row',
      reason: 'Reason',
      message: 'Note',
      kindValue: { movement: 'Movement', batch: 'Batch', item: 'Item' },
    },
    runsError: 'The import runs could not be loaded.',
    runsEmpty: 'No import runs yet.',
    pagerState: 'Page {{page}} of {{pages}} · {{total}} import runs',
    col: { file: 'File', when: 'When', size: 'Size', status: 'Status', action: 'Action' },
    status: { preview: 'Preview', committed: 'Committed', undone: 'Undone', failed: 'Failed' },
  },
}


/** The two on-demand reports: movements by period, and one storekeeper's month. */
const arReports2 = {
  admin: {
    reports: {
      movementsTitle: 'حركات حسب المدة',
      returned: 'مرتجع',
      storekeeperTitle: 'أمين المخزن',
      /* تنزيل إكسل: the same rows as a workbook, over the range chosen here. */
      excel: 'إكسل',
      excelStock: 'إكسل — المخزون',
      excelDailyManagement: 'إكسل — التقرير الإداري',
      excelExpiry: 'إكسل — الصلاحية',
      groupBy: 'التجميع',
      read: 'اعرض',
      totals: 'الإجمالي',
      rangeNote: 'من {{from}} إلى {{to}}',
      pickStorekeeper: 'اختر أمين المخزن',
      rangeInverted: 'تاريخ البداية بعد تاريخ النهاية. اختر مدى صحيحًا.',
      group: { day: 'باليوم', item: 'بالصنف', warehouse: 'بالعنبر', type: 'بالنوع' },
      movementType: { inflow: 'وارد', outflow: 'صادر', return: 'مرتجع', adjustment: 'تسوية', reversal: 'عكس' },
      movementCol: {
        /* One label per grouping: the column is not always a period. */
        day: 'اليوم',
        item: 'الصنف',
        warehouse: 'العنبر',
        type: 'النوع',
        key: 'المدة',
        inflow: 'وارد',
        outflow: 'صادر',
        adjustmentIn: 'تسوية وارد',
        adjustmentOut: 'تسوية صادر',
        reversal: 'عكس',
        net: 'الصافي',
      },
      keeper: { submissions: 'صرفيات', approvals: 'موافقات', rejections: 'مرفوض', adjustments: 'تسويات' },
    },
  },
}

const enReports2 = {
  admin: {
    reports: {
      movementsTitle: 'Movements by period',
      returned: 'Returned',
      storekeeperTitle: 'Storekeeper',
      excel: 'Excel',
      excelStock: 'Excel — stock',
      excelDailyManagement: 'Excel — the daily report',
      excelExpiry: 'Excel — expiry',
      groupBy: 'Group by',
      read: 'Show',
      totals: 'Total',
      rangeNote: '{{from}} to {{to}}',
      pickStorekeeper: 'Pick a storekeeper',
      rangeInverted: 'The start date is after the end date. Pick a valid range.',
      group: { day: 'By day', item: 'By item', warehouse: 'By chamber', type: 'By type' },
      movementType: {
        inflow: 'Inbound',
        outflow: 'Outbound',
        return: 'Returned',
        adjustment: 'Adjustment',
        reversal: 'Reversal',
      },
      movementCol: {
        day: 'Day',
        item: 'Item',
        warehouse: 'Chamber',
        type: 'Type',
        key: 'Period',
        inflow: 'Inflow',
        outflow: 'Outflow',
        adjustmentIn: 'Adjustment in',
        adjustmentOut: 'Adjustment out',
        reversal: 'Reversal',
        net: 'Net',
      },
      keeper: { submissions: 'Submissions', approvals: 'Approvals', rejections: 'Rejections', adjustments: 'Adjustments' },
    },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arItems)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enItems)
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arPermits)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enPermits)
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arBatches)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enBatches)
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arImport)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enImport)
const arPolish = {
  admin: {
    reports: {
      daily: {
        title: 'الحركة اليومية',
        mode: 'القراءة',
        modeDay: 'يوم واحد',
        modeRange: 'فترة',
        from: 'من',
        to: 'إلى',
        printNote: 'في الطباعة تبدأ كل صفحة بيوم واحد، واليوم الذي لم تحدث فيه حركة لا يُطبع.',
        day: 'اليوم',
        read: 'اعرض',
        item: 'الصنف',
        inflow: 'وارد',
        outflow: 'صادر',
        returned: 'مرتجع',
        total: 'إجمالي الكراتين',
        sum: 'الإجمالي',
        hint: 'اختر يوماً أو فترة ثم اعرض الحركة.',
        empty: 'لا توجد حركات مسجّلة في هذا اليوم.',
      },
    },
  },
  dispatch: {
    chooseItem: 'اختر الصنف',
    chooseChamber: 'من أي عنبر تأخذ؟',
    chamberAvailable: 'المتاح في العنبر',
    overChamber: 'العنبر لا يحمل هذا القدر، المتاح فيه {{qty}} كرتونة',
    changeItem: 'تغيير الصنف',
    changeChamber: 'تغيير العنبر',
    chambersCount_one: 'عنبر واحد',
    chambersCount_two: 'عنبران',
    chambersCount_few: '{{count}} عنابر',
    chambersCount_many: '{{count}} عنبراً',
    chambersCount_other: '{{count}} عنبر',
    batchesCount_one: 'دفعة واحدة',
    batchesCount_two: 'دفعتان',
    batchesCount_few: '{{count}} دفعات',
    batchesCount_many: '{{count}} دفعة',
    batchesCount_other: '{{count}} دفعة',
  },
  items: {
    showInactive: 'إظهار غير المفعّلة',
    where: {
      title: 'أين يوجد هذا الصنف الآن',
      empty: 'لا يوجد رصيد لهذا الصنف في أي عنبر.',
      chamber: 'العنبر',
      qty: 'الكمية',
      batches: 'عدد الدفعات',
      nearest: 'أقرب انتهاء',
    },
    ledger: {
      title: 'حركات الصنف',
      empty: 'لا توجد حركات مسجّلة لهذا الصنف.',
      date: 'التاريخ',
      type: 'الحركة',
      qty: 'الكمية',
      permit: 'رقم الإذن',
    },
    off: {
      action: 'إيقاف الصنف',
      restore: 'إرجاع الصنف',
      title: 'إيقاف الصنف',
      body: 'الصنف الموقوف لا يظهر في قائمة الأصناف ولا في محتويات العنابر، وحركاته وسجله يبقون في التقارير. لا يمكن إيقاف صنف ما زال فيه مخزون.',
      confirm: 'إيقاف الصنف',
      stopped: 'تم إيقاف الصنف.',
      restored: 'تم إرجاع الصنف.',
    },
  },
  chambers: {
    receive: {
      open: 'استلام بضاعة',
      pick: 'اختر الصنف الذي وصل',
      none: 'لا أصناف في المخزن بعد. يضيفها المدير ثم تستلمها هنا.',
    },
    addItem: {
      open: 'إضافة صنف',
      note: 'يُنشأ الصنف وتُسجَّل كميته كحركة وارد حقيقية في هذا العنبر، فلا مخزون بلا حركة.',
      production: 'تاريخ الإنتاج',
      cartons: 'الكراتين',
      submit: 'إضافة الصنف',
      missing: 'املأ الكود والاسم والتصنيف والكمية.',
      itemOnly: 'أُنشئ الصنف {{code}}، لكن الكمية لم تُسجَّل: {{error}}',
      searchItems: 'ابحث في الأصناف',
      pickItem: 'الصنف',
      newItem: 'صنف جديد (اكتب بياناته)',
      existingNote: 'الدفعة الجديدة تُحسب صلاحيتها من مدة صلاحية الصنف، وتُسجَّل كحركة وارد في هذا العنبر.',
      existingMissing: 'اختر الصنف واكتب الكمية.',
      submitBatch: 'إضافة الدفعة',
    },
  },
}

const enPolish = {
  admin: {
    reports: {
      daily: {
        title: 'Daily movement',
        mode: 'Read',
        modeDay: 'One day',
        modeRange: 'A range',
        from: 'From',
        to: 'To',
        printNote: 'When printed, every day starts its own page, and a day with no movement is left out.',
        day: 'Day',
        read: 'Show',
        item: 'Item',
        inflow: 'In',
        outflow: 'Out',
        returned: 'Return',
        total: 'Total cartons',
        sum: 'Total',
        hint: 'Pick a day or a range, then show the movement.',
        empty: 'No movements recorded on this day.',
      },
    },
  },
  dispatch: {
    chooseItem: 'Pick the item',
    chooseChamber: 'Which chamber are you taking from?',
    chamberAvailable: 'Available in this chamber',
    overChamber: 'This chamber does not hold that much: {{qty}} cartons are in it',
    changeItem: 'Change item',
    changeChamber: 'Change chamber',
    chambersCount_one: '{{count}} chamber',
    chambersCount_other: '{{count}} chambers',
    batchesCount_one: '{{count}} batch',
    batchesCount_other: '{{count}} batches',
  },
  items: {
    showInactive: 'Show inactive',
    where: {
      title: 'Where this item is now',
      empty: 'No stock of this item in any chamber.',
      chamber: 'Chamber',
      qty: 'Quantity',
      batches: 'Batches',
      nearest: 'Nearest expiry',
    },
    ledger: {
      title: 'This item\'s movements',
      empty: 'No movements recorded for this item.',
      date: 'Date',
      type: 'Movement',
      qty: 'Quantity',
      permit: 'Permit no.',
    },
    off: {
      action: 'Deactivate item',
      restore: 'Bring back',
      title: 'Deactivate item',
      body: 'A deactivated item leaves the item list and the chamber contents; its movements and history stay in the reports. An item that still has stock cannot be deactivated.',
      confirm: 'Deactivate item',
      stopped: 'Item deactivated.',
      restored: 'Item is back.',
    },
  },
  chambers: {
    receive: {
      open: 'Receive goods',
      pick: 'Pick the item that arrived',
      none: 'No items in the warehouse yet. The admin adds them, then you receive them here.',
    },
    addItem: {
      open: 'Add item',
      note: 'The item is created and its quantity is recorded as a real inbound movement in this chamber, so no stock exists without a movement.',
      production: 'Production date',
      cartons: 'Cartons',
      submit: 'Add item',
      missing: 'Fill in the code, the name, the category and the quantity.',
      itemOnly: 'Item {{code}} was created, but the quantity was not recorded: {{error}}',
      searchItems: 'Search the items',
      pickItem: 'The item',
      newItem: 'A new item (type its details)',
      existingNote: 'The new batch takes its expiry from the item own shelf life, and is recorded as an inbound movement in this chamber.',
      existingMissing: 'Pick the item and enter the quantity.',
      submitBatch: 'Add the batch',
    },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arReports2)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enReports2)
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arPolish)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enPolish)

// The dispatch is one permit with its lines (a two-chamber withdrawal is still
// one document), and the queue reads permits now, so both screens need words for
// a line and for the document's total.
const arPermitLines = {
  dispatch: {
    lines: 'سطور الإذن',
    addLine: 'أضف سطراً',
    remove: 'احذف السطر',
    total: 'إجمالي الإذن',
    lineHint: 'أضف سطراً لكل عنبر، ثم سجّل الإذن مرة واحدة.',
    line: 'عنبر {{chamber}} · {{qty}} كرتونة',
    noLines: 'لم تُضف سطوراً بعد',
    // Entry by keyboard: the field the cursor opens in, the grid's columns, and
    // the words that name a line left half-written instead of dropping it.
    itemPlaceholder: 'كود الصنف أو أول حروف الاسم',
    nextLine: 'السطر التالي',
    colLine: 'السطر',
    colCode: 'الكود',
    colItem: 'الصنف',
    colExpiry: 'الانتهاء',
    incompleteQty: 'الكمية على السطر ده لسه صفر',
    incompleteOver: 'الكمية أكبر من المتاح في الدفعة دي',
    incompleteItem: 'في كمية مكتوبة من غير صنف',
    incompletePermit: 'رقم الإذن لسه ناقص',
  },
  approvals: {
    lines_one: 'سطر واحد',
    lines_two: 'سطران',
    lines_few: '{{count}} سطور',
    lines_many: '{{count}} سطراً',
    lines_other: '{{count}} سطر',
    // A line that asks for more than its own batch holds. The same words are
    // used on the queue row and in the panel, so the two never disagree.
    shortLine: 'سطر قصير',
    shortLines_one: 'سطر واحد قصير',
    shortLines_two: 'سطران قصير',
    shortLines_few: '{{count}} سطور قصيرة',
    shortLines_many: '{{count}} سطراً قصيراً',
    shortLines_other: '{{count}} سطر قصير',
    shortLinesNotice:
      'السطور المعلّمة أكثر من رصيد دفعتها. الاعتماد مش متوقف: الرصيد ينزل تحت الصفر ويتصلح بعدين.',
    lineBalance: 'المتاح {{balance}}',
  },
  items: {
    ledger: {
      more: 'عرض المزيد من الحركات',
    },
  },
  admin: {
    queue: {
      lines: 'السطور',
      permitLines: 'سطور الإذن',
      permitNote: 'ملاحظة الاعتماد (اختياري)',
      permitReason: 'سبب الرفض',
      permitDecided: 'تم اعتماد الإذن',
      permitRejected: 'تم رفض الإذن',
    },
  },
}
const enPermitLines = {
  dispatch: {
    lines: 'Permit lines',
    addLine: 'Add a line',
    remove: 'Remove line',
    total: 'Permit total',
    lineHint: 'Add one line per chamber, then record the permit once.',
    line: '{{chamber}} · {{qty}}',
    noLines: 'No lines added yet',
    itemPlaceholder: 'Item code or the first letters of a name',
    nextLine: 'Next line',
    colLine: 'Line',
    colCode: 'Code',
    colItem: 'Item',
    colExpiry: 'Expiry',
    incompleteQty: 'The quantity on this line is still zero',
    incompleteOver: 'The quantity is more than this batch has left',
    incompleteItem: 'A quantity is typed but no item is chosen',
    incompletePermit: 'The permit number is still missing',
  },
  approvals: {
    lines_one: '{{count}} line',
    lines_other: '{{count}} lines',
    shortLine: 'Short line',
    shortLines_one: '{{count}} short line',
    shortLines_other: '{{count}} short lines',
    shortLinesNotice:
      'The marked lines ask for more than their batch holds. Approval is not blocked: the balance goes below zero and is corrected later.',
    lineBalance: 'Available {{balance}}',
  },
  items: {
    ledger: {
      more: 'Show more movements',
    },
  },
  admin: {
    queue: {
      lines: 'Lines',
      permitLines: 'Permit lines',
      permitNote: 'Approval note (optional)',
      permitReason: 'Reason for rejection',
      permitDecided: 'Permit approved',
      permitRejected: 'Permit rejected',
    },
  },
}
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arPermitLines)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enPermitLines)

// The bell (plan section 8). The server sends the source and the numbers; the
// words are here, in the same two languages as the rest of the screen.
const arBell = {
  bell: {
    title: 'التنبيهات',
    empty: 'لا شيء يحتاج انتباهك الآن',
    dismiss: 'إخفاء',
    total: '{{count}} تنبيه',
    source: {
      negative_balance: 'رصيد بالسالب',
      at_or_below_minimum: 'عند الحد الأدنى',
      zero_in_chamber: 'صفر في العنبر',
      expiring: 'قريب الانتهاء',
      expiring_summary: 'قبل الانتهاء بشهر',
      expired: 'منتهي الصلاحية',
    },
    detail: {
      negative: '{{item}} في {{chamber}}: {{qty}} كرتونة',
      minimum: '{{item}} في {{chamber}}: {{qty}} من {{min}}',
      zero: '{{item}} في {{chamber}}: لا شيء متبقٍ',
      expiring: '{{item}} في {{chamber}}: {{qty}} كرتونة، تنتهي بعد {{days}} يوم',
      expired: '{{item}} في {{chamber}}: {{qty}} كرتونة، انتهت قبل {{days}} يوم',
      expiringSummary_zero: 'لا دفعات تنتهي خلال {{days}} يومًا',
      expiringSummary_one: 'دفعة واحدة تنتهي خلال {{days}} يومًا: {{cartons}} كرتونة',
      expiringSummary_two: 'دفعتان تنتهيان خلال {{days}} يومًا: {{cartons}} كرتونة',
      expiringSummary_few: '{{count}} دفعات تنتهي خلال {{days}} يومًا: {{cartons}} كرتونة',
      expiringSummary_many: '{{count}} دفعة تنتهي خلال {{days}} يومًا: {{cartons}} كرتونة',
      expiringSummary_other: '{{count}} دفعة تنتهي خلال {{days}} يومًا: {{cartons}} كرتونة',
    },
  },
}
const enBell = {
  bell: {
    title: 'Notifications',
    empty: 'Nothing needs your attention now',
    dismiss: 'Dismiss',
    total: '{{count}} alerts',
    source: {
      negative_balance: 'Balance below zero',
      at_or_below_minimum: 'At or below the minimum',
      zero_in_chamber: 'None left in the chamber',
      expiring: 'Close to expiry',
      expiring_summary: 'Expiring within the month',
      expired: 'Expired',
    },
    detail: {
      negative: '{{item}} in chamber {{chamber}}: {{qty}} cartons',
      minimum: '{{item}} in chamber {{chamber}}: {{qty}} of {{min}}',
      zero: '{{item}} in chamber {{chamber}}: none left',
      expiring: '{{item}} in chamber {{chamber}}: {{qty}} cartons, {{days}} days left',
      expired: '{{item}} in chamber {{chamber}}: {{qty}} cartons, expired {{days}} days ago',
      expiringSummary_one: 'One batch expires within {{days}} days: {{cartons}} cartons',
      expiringSummary_other: '{{count}} batches expire within {{days}} days: {{cartons}} cartons',
    },
  },
}
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arBell)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enBell)

// The permit and account notices the bell also carries.
const arBellMore = {
  bell: {
    source: {
      permit_pending: 'إذن بانتظار الاعتماد',
      permit_rejected: 'إذن مرفوض',
      account_locked: 'حساب مقفل',
    },
    detail: {
      permitPending: 'إذن {{no}} ينتظر منذ {{days}} يوم · {{lines}} سطر',
      permitRejected: 'إذن {{no}}: {{reason}}',
      accountLocked: '{{username}} مقفل حتى {{until}} بعد {{count}} محاولات خاطئة',
    },
  },
}
const enBellMore = {
  bell: {
    source: {
      permit_pending: 'Permit waiting for a decision',
      permit_rejected: 'Permit rejected',
      account_locked: 'Account locked',
    },
    detail: {
      permitPending: 'Permit {{no}} waiting {{days}} days · {{lines}} lines',
      permitRejected: 'Permit {{no}}: {{reason}}',
      accountLocked: '{{username}} locked until {{until}} after {{count}} failed attempts',
    },
  },
}
// مسح الباركود. The camera reads the code; these are the words around it.
const arScan = {
  scan: {
    title: 'مسح الباركود',
    short: 'مسح',
    close: 'إغلاق',
    startCamera: 'شغّل الكاميرا',
    starting: 'بيفتح الكاميرا…',
    hint: 'وجّه الكاميرا على باركود الكرتونة، أو اكتب كود الصنف تحت.',
    live: 'الكاميرا شغالة: قرّب الباركود لحد ما يتقرأ.',
    manual: 'كود الصنف',
    manualHint: 'CHK-01',
    look: 'ابحث',
    looking: 'بيدوّر…',
    found: 'الصنف',
    dispatch: 'صرف هذا الصنف',
    open: 'افتح الصنف',
    again: 'امسح تاني',
    cameraNote: 'الكاميرا تحتاج صفحة آمنة أو نفس الجهاز. الكتابة بالكود شغالة في كل الأحوال.',
    problem: {
      noDetector: 'المتصفح ده مش بيقرأ الباركود من الكاميرا. اكتب الكود.',
      noCamera: 'الكاميرا مش متاحة أو مرفوضة. اكتب الكود.',
      notFound: 'مفيش صنف بالكود ده.',
      supplier: 'ده باركود المورّد، والتطبيق ما بيعرفش أصنافه. اكتب كود الصنف من الملصق.',
      offline: 'مش قادر يوصل للمخزن. جرّب تاني.',
    },
  },
}
const enScan = {
  scan: {
    title: 'Scan a barcode',
    short: 'Scan',
    close: 'Close',
    startCamera: 'Turn on the camera',
    starting: 'Opening the camera…',
    hint: 'Point the camera at the carton barcode, or type the item code below.',
    live: 'Camera on: bring the barcode close until it reads.',
    manual: 'Item code',
    manualHint: 'CHK-01',
    look: 'Look up',
    looking: 'Looking…',
    found: 'Item',
    dispatch: 'Dispatch this item',
    open: 'Open the item',
    again: 'Scan again',
    cameraNote: 'The camera needs a secure page or the same device. Typing the code works either way.',
    problem: {
      noDetector: 'This browser cannot read barcodes from the camera. Type the code.',
      noCamera: 'The camera is unavailable or was refused. Type the code.',
      notFound: 'No item carries this code.',
      supplier: "This is a supplier barcode, and the app does not know their numbers. Type the item code from the label.",
      offline: 'Could not reach the store. Try again.',
    },
  },
}
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arBellMore)
// ورقة الجرد المطبوعة. The paper the counter carries into the chamber.
const arCountSheet = {
  counts: {
    sheet: {
      title: 'ورقة جرد',
      blankTitle: 'ورقة جرد على الورق',
      blankHint: 'اطبع ورقة فاضية للعنبر من غير ما تفتح جرد. السطور هي نفسها اللي هتظهر في الجرد لما تفتحه.',
      openBlank: 'اطبع ورقة فاضية',
      printSheet: 'اطبع الورقة',
      print: 'طباعة',
      back: 'رجوع',
      chamber: 'العنبر',
      count: 'الجرد',
      noCount: 'بدون جرد مفتوح',
      date: 'التاريخ',
      lines: 'السطور',
      lineNo: '#',
      itemCode: 'كود الصنف',
      item: 'الصنف',
      production: 'الإنتاج',
      expiry: 'الانتهاء',
      qty: 'العدد',
      note: 'ملاحظة',
      countedBy: 'اسم من عدّ',
      signature: 'التوقيع',
      printedFrom: 'نسخة مطبوعة من سجل النظام',
      foot: 'اكتب العدد بالكراتين في خانة العدد. الورقة من غير أرصدة الدفتر عمدًا، عشان العدّ يطلع من العنبر مش من الشاشة.',
    },
  },
}
const enCountSheet = {
  counts: {
    sheet: {
      title: 'Count sheet',
      blankTitle: 'A blank count sheet',
      blankHint: 'Print a blank sheet for a chamber without opening a count. The lines are the ones the count will hold once you open it.',
      openBlank: 'Print a blank sheet',
      printSheet: 'Print the sheet',
      print: 'Print',
      back: 'Back',
      chamber: 'Chamber',
      count: 'Count',
      noCount: 'no count open',
      date: 'Date',
      lines: 'Lines',
      lineNo: '#',
      itemCode: 'Item code',
      item: 'Item',
      production: 'Produced',
      expiry: 'Expires',
      qty: 'Count',
      note: 'Note',
      countedBy: 'Counted by',
      signature: 'Signature',
      printedFrom: 'Printed from the system record',
      foot: 'Write the cartons in the count column. The sheet carries no book balance on purpose, so the count comes from the chamber, not the screen.',
    },
  },
}
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arScan)
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arCountSheet)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enCountSheet)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enScan)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enBellMore)

// The forced change-password screen, shown when the account still has the temporary password.
const arAccount = {
  account: {
    link: 'تغيير كلمة المرور',
    title: 'كلمة المرور',
    sub: 'غيّر كلمة مرورك. الأجهزة الأخرى المسجَّل عليها حسابك تخرج، وهذا الجهاز يبقى داخلاً.',
    current: 'كلمة المرور الحالية',
    next: 'كلمة المرور الجديدة',
    confirm: 'أعد كتابة كلمة المرور الجديدة',
    submit: 'حفظ كلمة المرور',
    busy: 'جارٍ الحفظ…',
    done: 'تم تغيير كلمة المرور. خرجت الأجهزة الأخرى، وأنت ما زلت داخلاً.',
    mismatch: 'كلمتا المرور الجديدتان غير متطابقتين.',
    wrongCurrent: 'كلمة المرور الحالية غير صحيحة.',
    weak: 'كلمة المرور الجديدة لا تحقق الشروط المذكورة.',
    network: 'لم يصل الطلب. تحقق من الشبكة ثم أعد المحاولة.',
    tooMany: 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.',
  },
  idleLock: {
    title: 'الشاشة مقفولة',
    sub: 'قُفلت الشاشة لأنها بقيت دون استخدام. أدخل كلمة المرور لتكمل من حيث توقفت، وما كتبته لم يضع.',
    password: 'كلمة المرور',
    unlock: 'فتح الشاشة',
    busy: 'جارٍ التحقق…',
    logout: 'خروج',
    wrong: 'كلمة المرور غير صحيحة.',
    tooMany: 'محاولات كثيرة. انتظر قليلاً.',
    network: 'لم يصل الطلب. تحقق من الشبكة.',
  },
  permits: {
    reject: {
      button: 'رفض الإذن',
      title: 'سبب الرفض',
      hint: 'اكتب سبب الرفض. يبقى مع الإذن ويظهر في سجل التدقيق.',
      confirm: 'تأكيد الرفض',
      cancel: 'تراجع',
      tooShort: 'اكتب سبباً من ثلاثة أحرف على الأقل.',
      done: 'تم رفض الإذن',
    },
  },
}
const enAccount = {
  account: {
    link: 'Change password',
    title: 'Password',
    sub: 'Change your password. Your other signed-in devices are signed out; this one stays signed in.',
    current: 'Current password',
    next: 'New password',
    confirm: 'Type the new password again',
    submit: 'Save password',
    busy: 'Saving…',
    done: 'Password changed. Your other devices were signed out and you are still signed in.',
    mismatch: 'The two new passwords do not match.',
    wrongCurrent: 'The current password is not right.',
    weak: 'The new password does not meet the rules listed.',
    network: 'The request did not arrive. Check the network and try again.',
    tooMany: 'Too many attempts. Wait a little and try again.',
  },
  idleLock: {
    title: 'Screen locked',
    sub: 'The screen was locked because it sat unused. Enter your password to carry on where you stopped. What you typed is still there.',
    password: 'Password',
    unlock: 'Unlock',
    busy: 'Checking…',
    logout: 'Log out',
    wrong: 'The password is not right.',
    tooMany: 'Too many attempts. Wait a little.',
    network: 'The request did not arrive. Check the network.',
  },
  permits: {
    reject: {
      button: 'Reject permit',
      title: 'Reason for rejection',
      hint: 'Write why it is rejected. It stays with the permit and shows in the audit log.',
      confirm: 'Confirm rejection',
      cancel: 'Back',
      tooShort: 'Write a reason of at least three characters.',
      done: 'Permit rejected',
    },
  },
}
const arForce = {
  forcePw: {
    title: 'اختر كلمة مرور جديدة',
    sub: 'هذه كلمة مرور مؤقتة. اختر كلمة مرور خاصة بك قبل المتابعة.',
    current: 'كلمة المرور الحالية (المؤقتة)',
    next: 'كلمة المرور الجديدة',
    confirm: 'أعد كتابة كلمة المرور الجديدة',
    rulesTitle: 'يجب أن تكون كلمة المرور',
    ruleLength: 'عشرة أحرف على الأقل',
    ruleUsername: 'مختلفة عن اسم المستخدم',
    ruleCommon: 'ليست من كلمات المرور الشائعة',
    ruleSame: 'مختلفة عن كلمة المرور المؤقتة',
    submit: 'حفظ ومتابعة',
    busy: 'جارٍ الحفظ…',
    cancel: 'رجوع لشاشة الدخول',
    errorTitle: 'لم تُحفظ كلمة المرور',
    mismatch: 'كلمتا المرور الجديدتان غير متطابقتين.',
    wrongCurrent: 'كلمة المرور الحالية غير صحيحة.',
    weak: 'كلمة المرور الجديدة لا تحقق الشروط المذكورة أعلاه.',
    network: 'لم يصل الطلب. تحقق من الشبكة ثم أعد المحاولة.',
    done: 'تم تغيير كلمة المرور. ادخل بكلمة المرور الجديدة.',
  },
}
const enForce = {
  forcePw: {
    title: 'Choose a new password',
    sub: 'This is a temporary password. Choose your own before you continue.',
    current: 'Current (temporary) password',
    next: 'New password',
    confirm: 'Type the new password again',
    rulesTitle: 'The password must be',
    ruleLength: 'at least ten characters',
    ruleUsername: 'different from the username',
    ruleCommon: 'not a common password',
    ruleSame: 'different from the temporary password',
    submit: 'Save and continue',
    busy: 'Saving…',
    cancel: 'Back to sign in',
    errorTitle: 'The password was not saved',
    mismatch: 'The two new passwords do not match.',
    wrongCurrent: 'The current password is not right.',
    weak: 'The new password does not meet the rules above.',
    network: 'The request did not arrive. Check the network and try again.',
    done: 'Password changed. Sign in with the new password.',
  },
}
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arForce)
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arAccount)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enForce)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enAccount)

const arCat = { categoryAdd: { label: 'تصنيف جديد', placeholder: 'مثل: دواجن', action: 'إضافة تصنيف', none: 'لا توجد تصنيفات بعد. أضف أول تصنيف أدناه.' } }
const enCat = { categoryAdd: { label: 'New category', placeholder: 'For example: Poultry', action: 'Add category', none: 'No categories yet. Add the first one below.' } }
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arCat)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enCat)

const arImp = {
  import: {
    checkCode: {
      R1: 'R1 عدد صفوف الحركات',
      R2: 'R2 وارد وصادر ومرتجع لكل عنبر',
      R3: 'R3 المجموع لكل صنف',
      R4: 'R4 الرصيد الختامي لكل دفعة',
      R5: 'R5 الرصيد الختامي لكل عنبر',
      R6: 'R6 أرقام الأذون',
      R7: 'R7 نسبة الحركات لأمناء المخزن',
      R8: 'R8 إعادة حساب الصلاحية',
      R9: 'R9 دفعات برصيد سالب',
      R10: 'R10 الأرصدة الافتتاحية',
    },
    issues: {
      title: 'أسباب الرفض والتنبيه',
      chamberHint: 'هذه العنابر غير موجودة في النظام. أضفها من شاشة العنابر بنفس الاسم كما في الملف، ثم أعد قراءة الملف.',
    },
    issue: {
      ITEM_UNKNOWN: 'صنف غير مذكور في ورقة الأصناف',
      ITEM_ZERO: 'الصنف مكتوب 0',
      QTY_FRACTIONAL: 'كمية بكسر',
      QTY_ZERO: 'كمية صفر',
      QTY_NEGATIVE: 'كمية بالسالب',
      QTY_MISSING: 'كمية غير مقروءة',
      TYPE_UNKNOWN: 'نوع حركة غير معروف',
      WAREHOUSE_UNKNOWN: 'عنبر غير موجود في النظام',
      CHAMBER_NOT_IN_REGISTER: 'عنبر غير موجود في النظام',
      DATE_MISSING: 'تاريخ الحركة غير مقروء',
      DATE_INVALID: 'تاريخ غير صالح',
      DATE_AMBIGUOUS: 'تاريخ ملتبس',
      PRODUCTION_DATE_MISSING: 'تاريخ الإنتاج غير مقروء',
      PRODUCTION_AFTER_MOVEMENT: 'الإنتاج بعد تاريخ الحركة',
      PERMIT_AMBIGUOUS: 'رقم إذن ملتبس',
      PERMIT_MISSING: 'بلا رقم إذن',
      DUPLICATE_MOVEMENT_ROW: 'صف مكرر',
      STOREKEEPER_UNKNOWN: 'أمين مخزن بلا حساب',
      EXPIRY_MISMATCH: 'الصلاحية لا تطابق المحسوبة',
      SHELF_LIFE_MISSING: 'مدة الصلاحية غير مقروءة',
      ITEM_MASTER_MISSING: 'صنف غير موجود في بيانات الأصناف',
      SHEET_NOT_RECOGNISED: 'ورقة غير معروفة',
    },
  },
}
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arImp)

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, { users: { noChambers: 'لا عنبر مُسند' } })

// Where this account is signed in. A session is a token family, so the screen
// says when it started, when it was last used, and which one is this device.
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  sessions: {
    title: 'الأجهزة والجلسات',
    sub: 'كل مكان مسجّل الدخول منه على حسابك. إنهاء الجلسة يمنعها من التجديد، ويخرج صاحبها بعد انتهاء صلاحية جلسته الحالية.',
    loading: 'جارٍ التحميل…',
    empty: 'لا توجد جلسات أخرى.',
    failed: 'تعذر تحميل الجلسات. أعد المحاولة.',
    current: 'هذا الجهاز',
    unknownDevice: 'جهاز غير معروف',
    started: 'بدأت',
    lastUsed: 'آخر استخدام',
    end: 'إنهاء الجلسة',
    ending: 'جارٍ الإنهاء…',
  },
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  sessions: {
    title: 'Devices and sessions',
    sub: 'Everywhere this account is signed in. Ending a session stops it from renewing; whoever holds it is signed out when their current session runs out.',
    loading: 'Loading…',
    empty: 'No other sessions.',
    failed: 'Could not load the sessions. Try again.',
    current: 'This device',
    unknownDevice: 'Unknown device',
    started: 'Started',
    lastUsed: 'Last used',
    end: 'End session',
    ending: 'Ending…',
  },
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, { users: { noChambers: 'No chamber assigned' } })
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  import: {
    chambers: {
      missingTitle: 'عنابر في الملف وليست في النظام',
      missingHint: 'هذه الأسماء كما هي في الملف. لن يُنشأ شيء إلا بعد الضغط على الزر.',
      nearTitle: 'أسماء تشبه عنبرًا موجودًا',
      nearHint: 'لم تُعرض كعنابر جديدة. صحّح الاسم في الملف ليطابق العنبر الموجود، أو غيّر اسم العنبر في النظام.',
      rows: '{{count}} صف',
      addAll: 'إضافة كل العنابر ({{count}})',
      added: 'أُضيفت العنابر. قُرئ الملف من جديد.',
      looksLike: 'يشبه: {{name}} ({{code}})',
    },
  },
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  import: {
    chambers: {
      missingTitle: 'Chambers in the file that are not in the system',
      missingHint: 'Names exactly as in the file. Nothing is created until you press the button.',
      nearTitle: 'Names that look like an existing chamber',
      nearHint: 'Not offered as new. Fix the name in the file to match the existing chamber, or rename the chamber here.',
      rows: '{{count}} rows',
      addAll: 'Add all chambers ({{count}})',
      added: 'Chambers added. The file was read again.',
      looksLike: 'Looks like: {{name}} ({{code}})',
    },
  },
})
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  import: { issues: { chamberHint: 'العنبر غير موجود في النظام. استخدم زر إضافة العنابر أعلاه، أو صحّح الاسم في الملف.' } },
})
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  import: {
    err: {
      IMPORT_ROWS_REJECTED:
        'الملف فيه {{rejectedMovements}} صف حركة و{{rejectedBatches}} صف دفعة مرفوض. صحّحها في الملف وأعد قراءته، أو استورد الصالح فقط بالزر الثاني.',
      STOREKEEPER_UNMAPPED: 'فيه أسماء أمناء مخازن في الملف غير مربوطة بمستخدم. اربطها ثم أعد المحاولة.',
      WAREHOUSE_CODE_TAKEN: 'كود العنبر مستخدم بالفعل.',
      generic: 'الخادم رفض الطلب. أعد المحاولة، وإن تكرر أبلغ المسؤول.',
    },
    partial: {
      commit: 'استورد الصالح فقط ({{vm}} حركة + {{vb}} دفعة) وتجاهل المرفوض ({{rejected}})',
      note: 'الصفوف المرفوضة ({{n}}) مذكورة بالأسفل وتبقى في سجل الاستيراد. لا يُسقط شيء بصمت.',
    },
    rejected: {
      title: 'الصفوف المرفوضة ({{n}})',
      help: 'هذه الصفوف لن تُستورد كما هي. صحّحها في الملف وأعد قراءته، أو استورد الصالح فقط.',
      download: 'تنزيل المرفوض (CSV)',
    },
  },
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  import: {
    err: {
      IMPORT_ROWS_REJECTED:
        'The file has {{rejectedMovements}} rejected movement rows and {{rejectedBatches}} rejected batch rows. Fix them and read the file again, or import the valid rows only with the second button.',
      STOREKEEPER_UNMAPPED: 'Some storekeeper names in the file are not mapped to a user. Map them and try again.',
      WAREHOUSE_CODE_TAKEN: 'That chamber code is already taken.',
      generic: 'The server refused the request. Try again, and tell the administrator if it repeats.',
    },
    partial: {
      commit: 'Import the valid rows only ({{vm}} movements + {{vb}} batches) and skip the rejected ({{rejected}})',
      note: 'The {{n}} rejected rows are listed below and stay in the import history. Nothing is dropped silently.',
    },
    rejected: {
      title: 'Rejected rows ({{n}})',
      help: 'These rows will not be imported as they are. Fix them in the file and read it again, or import the valid rows only.',
      download: 'Download the rejected rows (CSV)',
    },
  },
})
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  import: {
    keeper: {
      rows: '{{n}} صف',
      link: 'اربط الاسم بمستخدم',
      pick: 'اختر مستخدمًا',
      create: 'أنشئ مستخدم أمين مخزن',
      created:
        'أُنشئ المستخدم {{username}} بكلمة مرور مؤقتة: {{password}}. سلّمها له، ولن تظهر مرة أخرى. أعطه عنابره من شاشة المستخدمين.',
      blocked: 'لن ينفَّذ الاستيراد قبل ربط كل الأسماء أو إنشاء مستخدم لكل واحد.',
    },
  },
})
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  err: {
    WAREHOUSE_NOT_ASSIGNED: 'هذا العنبر غير مسند إليك. اطلب من المدير إسناده لك أولًا.',
    FORBIDDEN: 'هذا الإجراء ليس لدورك.',
    generic: 'لم يقبل الخادم هذا الطلب. أعد المحاولة، وأبلغ المدير إن تكرر.',
  },
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  err: {
    WAREHOUSE_NOT_ASSIGNED: 'This chamber is not assigned to you. Ask the admin to assign it first.',
    FORBIDDEN: 'This action is not for your role.',
    generic: 'The server refused the request. Try again, and tell the admin if it repeats.',
  },
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  import: {
    keeper: {
      rows: '{{n}} rows',
      link: 'Link the name to a user',
      pick: 'Pick a user',
      create: 'Create a storekeeper user',
      created:
        'User {{username}} created with the temporary password: {{password}}. Hand it over; it is not shown again. Assign their chambers from the users screen.',
      blocked: 'The import cannot run until every name is linked or has a user created for it.',
    },
  },
})

// The settings catalogue's descriptions are English and come from the server, so
// every key the shop actually has carries its own Arabic label here; a key with no
// entry falls back to the description rather than showing nothing.
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  settings: {
    company: {
      title: 'الشركة على الورق',
      hint: 'الاسم والعنوان والتليفون ورقم السجل بيتطبعوا في ترويسة كل مستند. اللوجو صورة بترفعها هنا.',
      upload: 'ارفع اللوجو',
      none: 'مفيش لوجو مرفوع، والورق بيرسم العلامة الافتراضية.',
      uploaded: 'اللوجو اتحفظ.',
      tooBig: 'الصورة أكبر من ٢ ميجابايت. صغّرها وارفعها تاني.',
      failed: 'اللوجو ما اترفعش. جرّب صورة PNG أو JPEG.',
    },
    items: {
      'expiry__thresholds__red': { label: 'حد النطاق الأحمر (أيام قبل الانتهاء)', hint: '' },
      'expiry__notifyDays': { label: 'التنبيه قبل الانتهاء (أيام)', hint: 'يظهر في الجرس قبل انتهاء الدفعة بهذا العدد من الأيام' },
      'expiry__thresholds__orange': { label: 'حد النطاق البرتقالي (أيام قبل الانتهاء)', hint: '' },
      'expiry__thresholds__yellow': { label: 'حد النطاق الأصفر (أيام قبل الانتهاء)', hint: '' },
      'stock__slowMovingDays': { label: 'الراكد بعد (أيام بدون صادر)', hint: 'الدفعة اللي عليها رصيد ومافيش صادر منها بالمدة دي تظهر في تقرير الأصناف الراكدة.' },
      'session__idleLockMinutes': { label: 'قفل الشاشة بعد (دقائق دون استخدام)', hint: '0 يعني لا تُقفل أبداً. إن كان على الشاشة إذن لم يُحفظ ينتظر القفل أربعة أضعاف المدة، ولا يضيع ما كُتب.' },
      'approval__cartonThreshold': { label: 'حد الكراتين اللي فوقه الصرف يحتاج اعتماد', hint: '0 يعني كل صرف يحتاج اعتماد.' },
      'approval__requireOverrideApproval': { label: 'أي صرف بتجاوز يحتاج اعتماد', hint: '' },
      'approval__requireAdjustmentApproval': { label: 'التسويات تحتاج اعتماد', hint: '' },
      'approval__countVarianceTolerance': { label: 'فرق الجرد المسموح به (كرتونة)', hint: 'الفرق الأكبر من كده يحتاج اعتماد.' },
      'approval__requireScanForOutflow': { label: 'صورة الإذن مطلوبة قبل الاعتماد', hint: '' },
      'approval__requireApprovalOutsideAssigned': { label: 'حركات خارج عنابر أمين المخزن تحتاج اعتماد', hint: '' },
      'approval__agingHours': { label: 'بعد كام ساعة يظهر الطلب في قائمة التأخير', hint: '' },
      'stock__allowNegativeOverride': { label: 'السماح بالرصيد السالب', hint: 'مقفول: لازم يفضل مغلق، وظهوره هنا للعلم فقط.' },
      'permits__scope': { label: 'نطاق ترقيم الأذون', hint: 'رقم الإذن لكل عنبر في السنة.' },
      'permits__gapWarningThreshold': { label: 'تنبيه لو رقم الإذن أقل من أعلى رقم بكذا', hint: '' },
      'files__maxUploadMb': { label: 'أقصى حجم للمرفق (ميجابايت)', hint: '' },
      'files__pdfRetentionMonths': { label: 'مدة الاحتفاظ بملفات PDF (بالشهور)', hint: '' },
      'backup__warnAfterHours': { label: 'تنبيه بعد كام ساعة بدون نسخة احتياطية', hint: '' },
      'backup__failAfterHours': { label: 'خطأ بعد كام ساعة بدون نسخة احتياطية', hint: '' },
      'sync__offlineStaleHours': { label: 'الطلب المعلّق الأقدم من كام ساعة يُراجع يدويًا', hint: '' },
      'sync__minAppVersion': { label: 'أقل إصدار مسموح للتطبيق', hint: 'الأجهزة الأقدم بتتطلب تحديث.' },
      'ui__defaultLocale': { label: 'لغة الواجهة الافتراضية', hint: '' },
      'report__dailyHour': { label: 'ساعة إصدار التقرير اليومي', hint: '' },
      'company__nameAr': { label: 'اسم الشركة على الورق (بالعربي)', hint: 'بيطبع في ترويسة كل مستند.' },
      'company__nameEn': { label: 'اسم الشركة على الورق (بالإنجليزي)', hint: 'بيطبع في النسخة الإنجليزية.' },
      'company__address': { label: 'العنوان', hint: 'سطر واحد تحت الاسم. لو فاضي مفيش سطر بيتطبع.' },
      'company__phone': { label: 'التليفون', hint: '' },
      'company__registerNo': { label: 'رقم السجل التجاري', hint: '' },
      'company__logoPath': { label: 'اللوجو', hint: 'بيتحط من صورة بترفعها، مش بالكتابة.' },
    },
    choice: {
      per_warehouse_year: 'لكل عنبر في السنة',
      ar: 'عربي',
      en: 'إنجليزي',
    },
    yes: 'نعم',
    no: 'لا',
  },
})

mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  settings: {
    company: {
      title: 'The company on the paper',
      hint: 'The name, address, phone and register print in the header of every document. The logo is an image you upload here.',
      upload: 'Upload the logo',
      none: 'No logo uploaded; the page draws its own mark.',
      uploaded: 'The logo is saved.',
      tooBig: 'The image is larger than 2 MB. Shrink it and upload it again.',
      failed: 'The logo was not uploaded. Try a PNG or a JPEG.',
    },
    items: {
      'expiry__thresholds__red': { label: 'Red band upper bound, in days before expiry' },
      'expiry__notifyDays': { label: 'Warn about expiry this many days ahead', hint: 'The bell shows a batch this many days before its expiry date' },
      'expiry__thresholds__orange': { label: 'Orange band upper bound, in days before expiry' },
      'expiry__thresholds__yellow': { label: 'Yellow band upper bound, in days before expiry' },
      'stock__slowMovingDays': { label: 'Slow-moving after (days with no outflow)', hint: 'A batch with stock and no outflow for this many days is named on the slow-moving list.' },
      'session__idleLockMinutes': { label: 'Lock the screen after (minutes unused)', hint: '0 means never. With an unsaved permit on screen the lock waits four times as long, and nothing typed is lost.' },
      'approval__cartonThreshold': { label: 'Outflow above this many cartons needs approval' },
      'approval__requireOverrideApproval': { label: 'Any dispatch that used an override needs approval' },
      'approval__requireAdjustmentApproval': { label: 'Adjustments always need approval' },
      'approval__countVarianceTolerance': { label: 'A count variance above this many cartons needs approval' },
      'approval__requireScanForOutflow': { label: 'Permit scan required before approval' },
      'approval__requireApprovalOutsideAssigned': { label: 'Movements outside the storekeeper chambers need approval' },
      'approval__agingHours': { label: 'When a pending submission appears on the aging list, in hours' },
      'stock__allowNegativeOverride': { label: 'Must stay off; shown so it is visible and locked' },
      'permits__scope': { label: 'Permit number uniqueness scope' },
      'permits__gapWarningThreshold': { label: 'Warn when a permit number is this far below the highest' },
      'files__maxUploadMb': { label: 'Attachment size limit in megabytes' },
      'files__pdfRetentionMonths': { label: 'How long generated PDFs are kept, in months' },
      'backup__warnAfterHours': { label: 'Health turns amber after this many hours without a backup' },
      'backup__failAfterHours': { label: 'Health turns red after this many hours without a backup' },
      'sync__offlineStaleHours': { label: 'A queued item older than this is held for review' },
      'sync__minAppVersion': { label: 'Phones below this version are told to update' },
      'ui__defaultLocale': { label: 'Default interface language' },
      'report__dailyHour': { label: 'Hour of the day the daily report is generated' },
      'company__nameAr': { label: 'Company name on the paper (Arabic)', hint: 'Printed in the header of every document' },
      'company__nameEn': { label: 'Company name on the paper (English)', hint: 'Printed on the English copy' },
      'company__address': { label: 'Address', hint: 'One line under the name; empty draws no line' },
      'company__phone': { label: 'Phone' },
      'company__registerNo': { label: 'Commercial register number' },
      'company__logoPath': { label: 'Logo', hint: 'Set by uploading an image, not by typing' },
    },
    choice: {
      per_warehouse_year: 'Per chamber, per year',
      ar: 'Arabic',
      en: 'English',
    },
    yes: 'Yes',
    no: 'No',
  },
})

// Counted phrases the screens ask for that the dictionary never had: without these
// i18next prints the key itself, so a header read "settings.sub".
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  "settings": {
    "sub": {
      "_one": "إعداد واحد",
      "_two": "إعدادين",
      "_few": "{{count}} إعدادات",
      "_many": "{{count}} إعدادًا",
      "_other": "{{count}} إعداد",
      "_zero": "مفيش إعدادات"
    }
  },
  "items": {
    "sub": {
      "_one": "صنف واحد",
      "_two": "صنفين",
      "_few": "{{count}} أصناف",
      "_many": "{{count}} صنفًا",
      "_other": "{{count}} صنف",
      "_zero": "مفيش أصناف"
    },
    "months": {
      "_one": "شهر واحد",
      "_two": "شهرين",
      "_few": "{{count}} شهور",
      "_many": "{{count}} شهرًا",
      "_other": "{{count}} شهر"
    }
  },
  "chambers": {
    "sub": {
      "_one": "عنبر واحد",
      "_two": "عنبرين",
      "_few": "{{count}} عنابر · {{holding}} كرتونة",
      "_many": "{{count}} عنبرًا · {{holding}} كرتونة",
      "_other": "{{count}} عنبر · {{holding}} كرتونة",
      "_zero": "مفيش عنابر"
    }
  },
  "batches": {
    "sub": {
      "_one": "دفعة واحدة",
      "_two": "دفعتين",
      "_few": "{{count}} دفعات",
      "_many": "{{count}} دفعة",
      "_other": "{{count}} دفعة",
      "_zero": "مفيش دفعات"
    }
  },
  "users": {
    "sub": {
      "_one": "مستخدم واحد",
      "_two": "مستخدمين",
      "_few": "{{count}} مستخدمين",
      "_many": "{{count}} مستخدمًا",
      "_other": "{{count}} مستخدم",
      "_zero": "مفيش مستخدمين"
    }
  },
  "approvals": {
    "lines": {
      "_one": "سطر واحد",
      "_two": "سطرين",
      "_few": "{{count}} سطور",
      "_many": "{{count}} سطرًا",
      "_other": "{{count}} سطر"
    }
  },
  "dispatch": {
    "chambersCount": {
      "_one": "عنبر واحد",
      "_two": "عنبرين",
      "_few": "{{count}} عنابر",
      "_many": "{{count}} عنبرًا",
      "_other": "{{count}} عنبر"
    },
    "batchesCount": {
      "_one": "دفعة واحدة",
      "_two": "دفعتين",
      "_few": "{{count}} دفعات",
      "_many": "{{count}} دفعة",
      "_other": "{{count}} دفعة"
    }
  },
  "permits": {
    "col": {
      "lineCount": {
        "_one": "سطر واحد",
        "_two": "سطرين",
        "_few": "{{count}} سطور",
        "_many": "{{count}} سطرًا",
        "_other": "{{count}} سطر"
      }
    }
  },
  "admin": {
    "audit": {
      "count": {
        "_one": "قيد واحد",
        "_two": "قيدين",
        "_few": "{{count}} قيود",
        "_many": "{{count}} قيدًا",
        "_other": "{{count}} قيد",
        "_zero": "مفيش قيود"
      },
      "verifyOk": "السلسلة سليمة حتى الآن ({{count}} قيد متحقق)",
      "verifyBroken": "السلسلة مكسورة عند القيد {{id}} ({{count}} قيد متحقق)"
    }
  }
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  "settings": {
    "sub": {
      "one": "{{count}} setting",
      "other": "{{count}} settings"
    }
  },
  "items": {
    "sub": {
      "one": "{{count}} item",
      "other": "{{count}} items"
    },
    "months": {
      "one": "{{count}} month",
      "other": "{{count}} months"
    }
  },
  "chambers": {
    "sub": {
      "one": "{{count}} chamber · {{holding}} cartons",
      "other": "{{count}} chambers · {{holding}} cartons"
    }
  },
  "batches": {
    "sub": {
      "one": "{{count}} batch",
      "other": "{{count}} batches"
    }
  },
  "users": {
    "sub": {
      "one": "{{count}} user",
      "other": "{{count}} users"
    }
  },
  "approvals": {
    "lines": {
      "one": "{{count}} line",
      "other": "{{count}} lines"
    }
  },
  "dispatch": {
    "chambersCount": {
      "one": "{{count}} chamber",
      "other": "{{count}} chambers"
    },
    "batchesCount": {
      "one": "{{count}} batch",
      "other": "{{count}} batches"
    }
  },
  "permits": {
    "col": {
      "lineCount": {
        "one": "{{count}} line",
        "other": "{{count}} lines"
      }
    }
  },
  "admin": {
    "audit": {
      "count": {
        "one": "{{count}} entry",
        "other": "{{count}} entries"
      },
      "verifyOk": "The chain checks out so far ({{count}} entries verified)",
      "verifyBroken": "The chain breaks at entry {{id}} ({{count}} entries verified)"
    }
  }
})

// حذف an import attempt that never wrote anything: its own action, next to the
// undo that a committed run keeps.
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  "import": {
    "delete": "حذف",
    "deleteConfirm": "حذف محاولة الاستيراد ({{file}}) من القائمة؟\n\nهذه المحاولة لم تكتب أي بيانات: لا حركة ولا دفعة ولا صنف ولا عنبر. الحذف يزيل سجل المحاولة والسطور التي قرأها الملف فقط.\n\nأنتقل؟",
    "deleted": "تم حذف محاولة الاستيراد من القائمة."
  },
  "audit": {
    "action": {
      "importDiscarded": "حذف محاولة استيراد"
    }
  }
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  "import": {
    "delete": "Delete",
    "deleteConfirm": "Remove the import attempt ({{file}}) from the list?\n\nThis attempt wrote no data: no movement, batch, item or chamber. Deleting removes the attempt record and the rows read from the file, and nothing else.\n\nContinue?",
    "deleted": "The import attempt was removed from the list."
  },
  "audit": {
    "action": {
      "importDiscarded": "Import attempt deleted"
    }
  }
})

// The file picker speaks the screen's language: the native input's own two
// strings are the browser's, not ours.
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  "import": {
    "chooseFile": "اختيار ملف",
    "noFile": "لم يتم اختيار ملف"
  }
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  "import": {
    "chooseFile": "Choose a file",
    "noFile": "No file chosen"
  }
})

// The bell's import sources: the run with refused rows, the run the reconciliation
// did not pass, and a chamber holding stock with no counted origin.
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  "bell": {
    "source": {
      "import_rejected": "استيراد فيه سطور مرفوضة",
      "reconciliation_difference": "اختلاف بين الملف والسجل",
      "opening_missing": "عنبر بدون جرد افتتاحي"
    },
    "detail": {
      "importRejected": "{{file}}: {{rows}} سطر مرفوض، افتح الاستيراد لمراجعتها",
      "reconciliation": "{{file}}: {{checks}} مطابقة لم تنجح بين الملف والسجل",
      "openingMissing_zero": "{{chamber}}: لا دفعات بلا جرد افتتاحي",
      "openingMissing_one": "{{chamber}}: دفعة واحدة بلا جرد افتتاحي",
      "openingMissing_two": "{{chamber}}: دفعتان بلا جرد افتتاحي",
      "openingMissing_few": "{{chamber}}: {{count}} دفعات بلا جرد افتتاحي",
      "openingMissing_many": "{{chamber}}: {{count}} دفعة بلا جرد افتتاحي",
      "openingMissing_other": "{{chamber}}: {{count}} دفعة بلا جرد افتتاحي"
    }
  }
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  "bell": {
    "source": {
      "import_rejected": "Import with refused rows",
      "reconciliation_difference": "Workbook and ledger disagree",
      "opening_missing": "Chamber with no opening count"
    },
    "detail": {
      "importRejected": "{{file}}: {{rows}} rows refused, open the import to review them",
      "reconciliation": "{{file}}: {{checks}} checks did not pass between the workbook and the ledger",
      "openingMissing_one": "Chamber {{chamber}}: one batch with no opening count",
      "openingMissing_other": "Chamber {{chamber}}: {{count}} batches with no opening count"
    }
  }
})

// The permit register's filters: the date range, the state and the direction.
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  "permits": {
    "filter": {
      "status": "الحالة",
      "anyStatus": "كل الحالات",
      "direction": "الاتجاه",
      "anyDirection": "كل الاتجاهات",
      "from": "من تاريخ",
      "to": "إلى تاريخ",
      "clear": "مسح الفلاتر"
    }
  }
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  "permits": {
    "filter": {
      "status": "Status",
      "anyStatus": "Any status",
      "direction": "Direction",
      "anyDirection": "Any direction",
      "from": "From date",
      "to": "To date",
      "clear": "Clear filters"
    }
  }
})

// 2026-12-10: a refused dispatch has to be readable, and the receiver is the one
// header field the floor types. The queue gained its own words because it is the
// only place a refusal is explained.
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  status: {
    failed: '{{count}} لم يُسجل',
    openOutbox: 'افتح قائمة الانتظار',
  },
  dispatch: {
    receiverHint: 'اسم المستلم',
    notRecorded: 'لم يُسجل الصرف',
    openOutbox: 'افتح قائمة الانتظار',
  },
  outbox: {
    help: 'كل صرف لم يصل للسجل يظهر هنا. راجع السبب، أعد الإرسال، أو احذفه لو كان خطأً في الكتابة.',
    stuck: '{{count}} صرف لم يُسجل ولم يصل للسجل',
    lines: '{{count}} سطر',
    retry: 'إعادة الإرسال',
    delete: 'حذف',
    failedHint: 'الخادم رفض هذا الصرف، فهو لم يصل للسجل بعد. صحّح السبب ثم أعد الإرسال.',
  },
  err: {
    VALIDATION_FAILED: 'بيانات الصرف غير مكتملة أو غير مقبولة. راجع الصنف والكمية ورقم الإذن.',
    PERMIT_DUPLICATE: 'رقم الإذن هذا مسجل بالفعل في نفس السنة. راجع الرقم في الورقة.',
    BATCH_EXPIRED: 'هذه الدفعة منتهية الصلاحية، ولا يمكن صرفها.',
    NOT_FOUND: 'الصنف أو الدفعة لم تعد موجودة في السجل.',
    DB_UNAVAILABLE: 'قاعدة البيانات غير متاحة الآن. الصرف محفوظ على الجهاز وسيُرسل تلقائياً.',
    RETRY_LATER: 'الخادم مشغول. الصرف محفوظ على الجهاز وسيُرسل عند إعادة المحاولة.',
    RATE_LIMITED: 'طلبات كثيرة في وقت قصير. انتظر قليلاً ثم أعد الإرسال.',
  },
})
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  status: {
    failed: '{{count}} not recorded',
    openOutbox: 'Open the queue',
  },
  dispatch: {
    receiverHint: 'Receiver name',
    notRecorded: 'The dispatch was not recorded',
    openOutbox: 'Open the queue',
  },
  outbox: {
    help: 'Anything that has not reached the ledger waits here. Read why, send it again, or delete it if it was typed by mistake.',
    stuck: '{{count}} dispatch(es) never reached the ledger',
    lines: '{{count}} line(s)',
    retry: 'Send again',
    delete: 'Delete',
    failedHint: 'The server refused this dispatch, so it is not in the ledger yet. Fix the reason, then send it again.',
  },
  err: {
    VALIDATION_FAILED: 'The dispatch is incomplete or not accepted. Check the item, the quantity and the permit number.',
    PERMIT_DUPLICATE: 'That permit number is already recorded in this year. Check the number on the paper.',
    BATCH_EXPIRED: 'This batch is expired and cannot be dispatched.',
    NOT_FOUND: 'That item or batch is no longer in the register.',
    DB_UNAVAILABLE: 'The database is not reachable. The dispatch is saved on the device and sends itself.',
    RETRY_LATER: 'The server is busy. The dispatch is saved on the device and will send on the next try.',
    RATE_LIMITED: 'Too many requests in a short time. Wait a moment, then send again.',
  },
})


// ---------------------------------------------------------------------------
// الوجهات: the destination list (2026-12-10). A destination was free text, so a
// report could not say how much one customer took; it is now a list the admin
// keeps and every form picks from.
// ---------------------------------------------------------------------------
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, {
  nav: { destinations: 'الوجهات' },
  destinations: {
    title: 'الوجهات',
    sub: '{{count}} وجهة',
    addTitle: 'إضافة وجهة',
    addHint: 'الوجهة هي الجهة اللي بتخرج لها البضاعة: عميل أو محل أو فرع.',
    nameAr: 'الاسم بالعربي',
    nameEn: 'الاسم بالإنجليزي',
    nameArHint: 'مثال: محمد عبد الرحمن',
    nameEnHint: 'اختياري، بيطلع في الورق الإنجليزي',
    add: 'إضافة',
    added: 'اتضافت {{name}}',
    saved: 'الاسم اتعدل',
    rename: 'تعديل',
    save: 'حفظ',
    retire: 'إيقاف',
    restore: 'إرجاع',
    retired: '{{name}} اتوقفت ومش هتظهر في النماذج',
    restored: '{{name}} رجعت للقايمة',
    active: 'شغالة',
    inactive: 'موقوفة',
    used: 'حركات',
    state: 'الحالة',
    empty: 'مفيش وجهات لسه',
    emptyHint: 'ضيف أول وجهة من الفورم فوق. الوجهة اللي بتتسجل هنا هي اللي هتظهر في الصرف والكشف والتقارير.',
    error: 'الوجهات مش راضية تحمل',
    retireHint: 'الوجهة اللي اتوقفت بتفضل في التقارير القديمة زي ما هي؛ الإيقاف بيمنع اختيارها في الجديد بس.',
  },
  dispatch: { destinationNone: 'بدون وجهة' },
  permits: {
    col: { destination: 'الوجهة' },
    form: { destination: 'الوجهة', destinationNone: 'بدون وجهة' },
  },
  admin: {
    reports: {
      group: { destination: 'بالوجهة' },
      movementCol: { destination: 'الوجهة' },
    },
  },
})

mergeDeep(resources.en.translation as unknown as Record<string, unknown>, {
  nav: { destinations: 'Destinations' },
  destinations: {
    title: 'Destinations',
    sub: '{{count}} destination(s)',
    addTitle: 'Add a destination',
    addHint: 'A destination is where the goods went: a customer, a shop, a branch.',
    nameAr: 'Name in Arabic',
    nameEn: 'Name in English',
    nameArHint: 'For example: Mohamed Abdelrahman',
    nameEnHint: 'Optional; it prints on the English paper',
    add: 'Add',
    added: '{{name}} was added',
    saved: 'The name was changed',
    rename: 'Rename',
    save: 'Save',
    retire: 'Retire',
    restore: 'Bring back',
    retired: '{{name}} is retired and no longer offered on the forms',
    restored: '{{name}} is back on the list',
    active: 'In use',
    inactive: 'Retired',
    used: 'Movements',
    state: 'State',
    empty: 'No destinations yet',
    emptyHint: 'Add the first one above. What is recorded here is what the dispatch, the permit and the reports offer.',
    error: 'The destinations did not load',
    retireHint: 'A retired destination stays on the reports it is already in. Retiring only takes it off the forms.',
  },
  dispatch: { destinationNone: 'No destination' },
  permits: {
    col: { destination: 'Destination' },
    form: { destination: 'Destination', destinationNone: 'No destination' },
  },
  admin: {
    reports: {
      group: { destination: 'By destination' },
      movementCol: { destination: 'Destination' },
    },
  },
})

/**
 * The search box: the words on the box itself and the three groups it answers
 * with. Arabic needs its own plural forms for the line count, or i18next falls
 * back to the English string for two, few and many.
 */
const arSearch = {
  search: {
    placeholder: 'ابحث برقم الإذن أو الصنف أو الدفعة',
    results: 'نتائج البحث',
    nothing: 'لا شيء بهذا الاسم',
    lines_one: 'سطر واحد',
    lines_two: 'سطران',
    lines_few: '{{count}} سطور',
    lines_many: '{{count}} سطرًا',
    lines_other: '{{count}} سطر',
    lines_zero: 'بلا سطور',
    chamber: 'عنبر',
    made: 'إنتاج',
    expires: 'انتهاء',
    left: 'متبقٍ',
    batchMeta: 'إنتاج {{production}} · انتهاء {{expiry}} · متبقٍ {{qty}}',
    group: { permits: 'أذون', items: 'أصناف', batches: 'دفعات' },
    direction: {
      inflow: 'وارد',
      outflow: 'صادر',
      return: 'مرتجع',
      adjustment: 'تسوية',
      reversal: 'عكس',
    },
  },
}

const enSearch = {
  search: {
    placeholder: 'Search a permit number, an item or a batch',
    results: 'Search results',
    nothing: 'Nothing by that name',
    lines_one: 'one line',
    lines_other: '{{count}} lines',
    lines_zero: 'no lines',
    chamber: 'Chamber',
    made: 'made',
    expires: 'expires',
    left: 'left',
    batchMeta: 'made {{production}} · expires {{expiry}} · {{qty}} left',
    group: { permits: 'Permits', items: 'Items', batches: 'Batches' },
    direction: {
      inflow: 'In',
      outflow: 'Out',
      return: 'Return',
      adjustment: 'Adjustment',
      reversal: 'Reversal',
    },
  },
}


const arReset = {
  settings: {
    reset: {
      title: 'مسح كل البيانات',
      body: 'يمسح المخزن كله: الأصناف والعنابر والدفعات والأرصدة والحركات والأذون والجرد والاستيراد وسجل التدقيق. لا رجعة فيه إلا من النسخة الاحتياطية التي تُؤخذ قبل المسح، ويُتحقق منها قبل أن يُحذف أي شيء.',
      keeps: 'الذي يبقى: حسابك أنت، والإعدادات، والقوائم المرجعية (الفئات والجهات).',
      counts: 'الجداول التي تُمسح: {{tables}}',
      press: 'امسح كل البيانات',
      password: 'كلمة مرورك',
      confirm: 'تأكيد المسح',
      working: 'جارٍ المسح...',
      cancel: 'إلغاء',
      done: 'تم المسح. النسخة الاحتياطية محفوظة في:',
    },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arSearch)

const arItemDetail = {
  itemDetail: {
    back: 'رجوع',
    moveType: 'نوع الحركة',
    moveTypeAll: 'كل الأنواع',
    // One heading says what the two fields filter by; the fields themselves say
    // only من and إلى, the way every other date range in the app does.
    filterBy: 'فلترة بتاريخ الإنتاج',
    from: 'من',
    to: 'إلى',
    clear: 'إلغاء التاريخ',
    total: 'الإجمالي في المتناول',
    cartons: 'كرتونة',
    summary: '{{batches}} دفعة في {{chambers}} عنبر',
    chambers: 'العنابر',
    chamber: 'العنبر',
    batchesCount: 'عدد الدفعات',
    batches: 'الدفعات',
    movements: 'الحركات',
    production: 'الإنتاج',
    expiry: 'الانتهاء',
    state: 'الحالة',
    qty: 'الكمية',
    date: 'التاريخ',
    type: 'النوع',
    paper: 'الإذن أو الجهة',
    noChambers: 'لا يوجد رصيد في أي عنبر.',
    noBatches: 'لا دفعات في هذه الفترة.',
    noMovements: 'لا حركات في هذه الفترة.',
    error: 'تعذر تحميل الصنف',
    band: { expired: 'منتهي', expiredSoon: 'قريب الانتهاء', soon: 'قريب الانتهاء', watch: 'تحت المراقبة', fresh: 'طازج' },
    move: { inflow: 'وارد', outflow: 'صادر', adjustment: 'تسوية', reversal: 'عكس', opening_count: 'جرد افتتاحي' },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arReset)
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arItemDetail)

const enReset = {
  settings: {
    reset: {
      title: 'Wipe all data',
      body: 'Empties the warehouse: items, chambers, batches, balances, movements, permits, counts, imports and the audit trail. There is no undo except the copy taken before the wipe, and that copy is checked before anything is deleted.',
      keeps: 'What stays: your own account, the settings, and the reference lists (categories and destinations).',
      counts: 'Tables that are emptied: {{tables}}',
      press: 'Wipe all data',
      password: 'Your password',
      confirm: 'Confirm the wipe',
      working: 'Wiping...',
      cancel: 'Cancel',
      done: 'Done. The copy is saved at:',
    },
  },
}

mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enSearch)

const enItemDetail = {
  itemDetail: {
    back: 'Back',
    moveType: 'Movement type',
    moveTypeAll: 'All types',
    filterBy: 'Filter by production date',
    from: 'From',
    to: 'To',
    clear: 'Clear dates',
    total: 'On hand',
    cartons: 'cartons',
    summary: '{{batches}} batches in {{chambers}} chambers',
    chambers: 'Chambers',
    chamber: 'Chamber',
    batchesCount: 'Batches',
    batches: 'Batches',
    movements: 'Movements',
    production: 'Made',
    expiry: 'Expires',
    state: 'State',
    qty: 'Quantity',
    date: 'Date',
    type: 'Type',
    paper: 'Permit or destination',
    noChambers: 'No stock in any chamber.',
    noBatches: 'No batches in this range.',
    noMovements: 'No movements in this range.',
    error: 'Could not load the item',
    band: { expired: 'Expired', expiredSoon: 'Expiring', soon: 'Expiring', watch: 'Watch', fresh: 'Fresh' },
    move: { inflow: 'In', outflow: 'Out', adjustment: 'Adjustment', reversal: 'Reversal', opening_count: 'Opening count' },
  },
}

mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enReset)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enItemDetail)

/*
 * Correcting a permit: the header while it is still open, removing a draft the
 * ledger never saw, and undoing an approved one in a single action.
 *
 * The owner's words (2026-12-11): "الرقم على الورق هو الحقيقة". A number typed
 * wrong used to hold that number for ever, and undoing a thirty-line permit took
 * thirty reversals.
 */
const arPermitCorrections = {
  permits: {
    edit: {
      open: 'تعديل بيانات الإذن',
      title: 'تعديل بيانات الإذن',
      hint: 'التعديل متاح والإذن مسودة أو في الانتظار. بعد الاعتماد لا يُعدَّل الإذن، بل يُلغى. وتاريخ الإذن يسحب معه سطوره.',
      save: 'حفظ التعديل',
      saved: 'تم تعديل الإذن.',
      duplicate: 'الرقم ده مستخدم في إذن تاني في نفس السنة. اختر رقماً غيره.',
      beforeHeader: 'في سطر على الإذن بتاريخ قبل التاريخ الجديد، فلا يصح تأخير الإذن عنه.',
    },
    remove: {
      open: 'حذف الإذن',
      title: 'حذف الإذن نهائياً',
      body: 'الإذن لم يسجل أي حركة مخزنية، فحذفه يحرر رقمه لاستخدامه في الإذن الصح. الإذن يُحفظ كاملاً في سجل التدقيق.',
      confirm: 'احذف الإذن',
      cancel: 'تراجع',
      done: 'حُذف الإذن {{no}} وتحرر رقمه.',
      refused: 'الإذن اتسجل في المخزن، فلا يُحذف. الغِه بدل ذلك.',
    },
    reverse: {
      open: 'إلغاء الإذن بالكامل',
      title: 'سبب الإلغاء',
      hint: 'كل سطور الإذن تُعكس مرة واحدة، والمخزون يرجع زي ما كان قبل الإذن.',
      confirm: 'الغِ الإذن',
      cancel: 'تراجع',
      tooShort: 'اكتب سبب الإلغاء.',
      done: 'أُلغي الإذن ورجع المخزون.',
      partial: 'أُلغي {{done}} سطراً، و{{skipped}} كان ملغياً من قبل.',
      already: 'كل سطور الإذن ملغية بالفعل.',
      notApproved: 'الإذن لم يُعتمد بعد، فمفيش حركة تتلغي.',
    },
    reversed: {
      pill: 'ملغي',
      title: 'الإذن ملغي',
      body: '{{reversed}} من {{total}} سطور معكوسة، والمخزون رجع.',
      by: 'ألغاه {{name}}',
    },
  },
}

const enPermitCorrections = {
  permits: {
    edit: {
      open: 'Edit the permit',
      title: 'Edit the permit',
      hint: 'The header can be corrected while the permit is a draft or waiting for approval. Once it is approved it is not edited, it is cancelled. The permit date carries its lines with it.',
      save: 'Save',
      saved: 'Permit updated.',
      duplicate: 'Another permit already holds that number this year. Pick a different one.',
      beforeHeader: 'A line on this permit is dated before the new date, so the permit cannot move past it.',
    },
    remove: {
      open: 'Delete the permit',
      title: 'Delete the permit',
      body: 'This permit never wrote a movement, so deleting it releases its number for the right one. The whole document is kept in the audit log.',
      confirm: 'Delete',
      cancel: 'Keep it',
      done: 'Permit {{no}} deleted and its number released.',
      refused: 'This permit is in the ledger, so it is not deleted. Cancel it instead.',
    },
    reverse: {
      open: 'Cancel the whole permit',
      title: 'Why it is cancelled',
      hint: 'Every line is reversed in one action and the stock goes back to what it was.',
      confirm: 'Cancel the permit',
      cancel: 'Keep it',
      tooShort: 'Write the reason.',
      done: 'The permit was cancelled and the stock came back.',
      partial: '{{done}} lines reversed; {{skipped}} had already been reversed.',
      already: 'Every line of this permit is already reversed.',
      notApproved: 'This permit is not approved yet, so there is no movement to undo.',
    },
    reversed: {
      pill: 'Cancelled',
      title: 'This permit is cancelled',
      body: '{{reversed}} of {{total}} lines reversed; the stock came back.',
      by: 'Cancelled by {{name}}',
    },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arPermitCorrections)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enPermitCorrections)

/**
 * Correcting a batch that was received wrong. The storekeeper takes goods in
 * himself, so a wrong production date on the floor is a matter of when, not if;
 * the screen says what the correction does and what it leaves alone.
 */
const arBatchCorrections = {
  batches: {
    correct: {
      open: 'تصحيح بيانات الدفعة',
      title: 'تصحيح الدفعة',
      hint: 'تاريخ الإنتاج أو العنبر. الصلاحية تُحسب من جديد من مدة صلاحية الصنف على التاريخ الجديد، والحركات والرصيد لا يتغيران: الكراتين لم تتحرك، الذي يتغير ما يقوله الملصق عليها.',
      reason: 'سبب التصحيح',
      reasonHint: 'مثال: التاريخ على الكرتونة 40 يوم',
      expiryNote: 'غيّرتَ التاريخ؟ تاريخ الانتهاء يُحسب من جديد وحده من مدة الصلاحية.',
      save: 'حفظ التصحيح',
      saved: 'حُفظ التصحيح، وسطر في سجل التدقيق يحمل القديم والجديد والسبب.',
      reasonRequired: 'اكتب سبب التصحيح، ثلاثة أحرف على الأقل.',
      nothingChanged: 'لم يتغير شيء، فلا شيء ليُحفظ.',
      exists: 'فيه دفعة لنفس الصنف بنفس تاريخ الإنتاج في هذا العنبر. صحّح تاريخها أو عنبرها بدل أن تصير دفعتين متكررتين.',
      invalid: 'التاريخ غير مقبول: إما أنه في المستقبل، أو أن للصنف مدة صلاحية غير سارية على ذلك اليوم.',
    },
  },
}

const enBatchCorrections = {
  batches: {
    correct: {
      open: 'Correct the batch',
      title: 'Correct the batch',
      hint: 'The production date or the chamber. The expiry is recomputed from the shelf life in force on the new date, and the movements and the balance do not change: the cartons did not move, only what the label on them says.',
      reason: 'Why it is corrected',
      reasonHint: 'For example: the carton says 40 days',
      expiryNote: 'Changed the date? The expiry date is recomputed on its own from the shelf life.',
      save: 'Save the correction',
      saved: 'Correction saved, with a row in the audit log holding the old value, the new one and the reason.',
      reasonRequired: 'Write the reason, three letters at least.',
      nothingChanged: 'Nothing changed, so there is nothing to save.',
      exists: 'This item already has a batch with that production date in this chamber. Correct that one, or its chamber, instead of making a duplicate.',
      invalid: 'That date is not accepted: either it is in the future, or the item has no shelf life in force on that day.',
    },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arBatchCorrections)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enBatchCorrections)

/**
 * الأصناف الراكدة: stock that still sits with nothing leaving it, next to its
 * expiry. The N comes from the setting, so the words never fix a number.
 */
const arSlowStock = {
  admin: {
    reports: {
      slowTitle: 'أصناف راكدة',
      slowLead: 'دفعات عليها رصيد ومافيش صادر منها من {{days}} يوم أو أكثر، جنب تاريخ انتهائها. القائمة للقراءة فقط، ومدة الركود إعداد في الإعدادات.',
      slowEmpty: 'مفيش دفعة عليها رصيد وراكدة {{days}} يوم أو أكثر.',
      slowLastOut: 'آخر صادر',
      slowNever: 'مفيش صادر',
      slowIdle: 'أيام بلا صادر',
    },
  },
}

const enSlowStock = {
  admin: {
    reports: {
      slowTitle: 'Slow-moving stock',
      slowLead: 'Batches that still hold stock and have had nothing leave them for {{days}} days or more, next to their expiry. The list is read-only, and the number of days is a setting.',
      slowEmpty: 'No batch with stock has sat for {{days}} days or more.',
      slowLastOut: 'Last outflow',
      slowNever: 'Never left',
      slowIdle: 'Days without outflow',
    },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arSlowStock)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enSlowStock)

/* -------------------------------------------------------------------------
   2026-12-12: the reports page as a document.

   The owner asked for the permit's own paper on the reports page: the company
   and the report's name in the header, the period in the boxed reference, and
   one place that says what can be produced and for which period. The strings
   here are only the furniture of that page; the rows and their labels stay in
   the admin.reports block above.
   ------------------------------------------------------------------------- */
const arReportDoc = {
  repdoc: {
    notForRole: 'الجزء ده مش متاح لدورك.',
    copy: 'نسخة من سجل النظام',
    pick: 'التقارير اللي تقدر تطلعها',
    period: 'الفترة',
    day: 'يوم',
    range: 'فترة',
    from: 'من',
    to: 'إلى',
    asOf: 'التاريخ',
    groupBy: 'التجميع',
    keeper: 'أمين المخزن',
    pickKeeper: 'اختر أمين المخزن',
    read: 'اعرض التقرير',
    reading: 'جارٍ القراءة…',
    print: 'طباعة',
    printSection: 'اطبع القسم ده لوحده',
    summary: 'الملخص',
    total: 'الإجمالي',
    net: 'الصافي',
    empty: 'مافيش حركات في الفترة دي.',
    emptyAging: 'مافيش طلبات منتظرة.',
    emptyExpiry: 'مافيش دفعات قريبة الانتهاء.',
    readHint: 'اختار الفترة واضغط «اعرض التقرير».',
    readHintKeeper: 'اختار أمين المخزن والفترة واضغط «اعرض التقرير».',
    rangeInverted: '«من» بعد «إلى»: صحّح الفترة الأول.',
    searchPlaceholder: 'ابحث في الجدول',
    searchCount: '{{shown}} من {{total}} صف',
    pageSize: 'صفوف في الصفحة',
    prev: 'السابق',
    next: 'التالي',
    pageOf: 'صفحة {{page}} من {{pages}}',
    noMatch: 'مافيش صف يطابق البحث.',
    sumShown: 'إجمالي المعروض',
    excelStock: 'إكسل المخزون',
    excelDaily: 'إكسل الحركة اليومية',
    excelDailyManagement: 'إكسل التقرير الإداري',
    excelMovements: 'إكسل الحركات',
    excelLedger: 'إكسل سجل الحركات',
    excelExpiry: 'إكسل الصلاحية',
    name: {
      stock: 'المخزون الآن',
      daily: 'الحركة اليومية',
      movements: 'الحركات',
      keeper: 'أمين المخزن',
      expiry: 'الصلاحية',
      slow: 'الأصناف الراكدة',
    },
    what: {
      stock: 'اللي في العنابر الآن، وأرقام المخزون والمطابقة',
      daily: 'وارد وصادر كل صنف في يوم، أو صفحة لكل يوم في فترة',
      movements: 'الحركات في الفترة مجمّعة باليوم أو الصنف أو العنبر',
      keeper: 'اللي سجّله أمين مخزن واحد في الفترة',
      expiry: 'الدفعات اللي قربت تنتهي أو انتهت، الأقرب انتهاءً الأول',
      slow: 'دفعات عليها رصيد ومافيش صادر منها من مدة',
    },
    keeperStats: {
      submissions: 'أذون سجّلها (بتاريخ الإذن)',
      approvals: 'اعتمادات (بتاريخ القرار)',
      rejections: 'مرفوضة (بتاريخ القرار)',
      pending: 'معلّقة (بتاريخ الإذن)',
      conflicted: 'متعارضة (بتاريخ الاستلام)',
      adjustments: 'تسويات (بتاريخ الحركة)',
      offlineNote: 'الصرف اللي لسه في الطابور على الموبايل ما وصلش السيرفر، فمش محسوب هنا. عدده على شاشة الانتظار.',
      permitNo: 'الإذن',
      permitDate: 'التاريخ',
      item: 'الصنف',
      chamber: 'العنبر',
      qty: 'الكراتين',
      status: 'الحالة',
      permitRows: 'الأذون تحت الرقم: {{count}}',
    },
  },
  settings: {
    account: {
      title: 'كلمة المرور',
      note: 'تغيير كلمة مرورك من هنا. مفيش زرار على كل الشاشات خلاص.',
    },
  },
}

const enReportDoc = {
  repdoc: {
    notForRole: 'This part is not available for your role.',
    copy: 'Copy of the system record',
    pick: 'Reports you can produce',
    period: 'Period',
    day: 'One day',
    range: 'A period',
    from: 'From',
    to: 'To',
    asOf: 'As of',
    groupBy: 'Grouped by',
    keeper: 'Storekeeper',
    pickKeeper: 'Choose a storekeeper',
    read: 'Show report',
    reading: 'Reading…',
    print: 'Print',
    printSection: 'Print this section on its own',
    summary: 'Summary',
    total: 'Total',
    net: 'Net',
    empty: 'No movements in this period.',
    emptyAging: 'Nothing is waiting.',
    emptyExpiry: 'No batch is near its expiry.',
    readHint: 'Choose the period, then Show report.',
    readHintKeeper: 'Choose the storekeeper and the period, then Show report.',
    rangeInverted: 'From is after To: fix the period first.',
    searchPlaceholder: 'Search this table',
    searchCount: '{{shown}} of {{total}} rows',
    pageSize: 'Rows per page',
    prev: 'Previous',
    next: 'Next',
    pageOf: 'Page {{page}} of {{pages}}',
    noMatch: 'No row matches the search.',
    sumShown: 'Total of the rows shown',
    excelStock: 'Excel, stock',
    excelDaily: 'Excel, daily movement',
    excelDailyManagement: 'Excel, management report',
    excelMovements: 'Excel, movements',
    excelLedger: 'Excel, ledger',
    excelExpiry: 'Excel, expiry',
    name: {
      stock: 'Stock now',
      daily: 'Daily movement',
      movements: 'Movements',
      keeper: 'Storekeeper',
      expiry: 'Expiry',
      slow: 'Slow-moving stock',
    },
    what: {
      stock: 'What the chambers hold now, with the stock figures and the reconciliation',
      daily: 'What came in and went out per item for one day, or one page per day',
      movements: 'The period grouped by day, item, chamber or type',
      keeper: 'What one storekeeper recorded in the period',
      expiry: 'Batches near expiry or past it, soonest first',
      slow: 'Batches still holding stock with no outflow for a while',
    },
    keeperStats: {
      submissions: 'Permits recorded (by permit date)',
      approvals: 'Approved (by decision date)',
      rejections: 'Rejected (by decision date)',
      pending: 'Waiting for a decision (by permit date)',
      conflicted: 'In conflict (by arrival date)',
      adjustments: 'Adjustments (by movement date)',
      offlineNote: 'Dispatches still queued on a phone have not reached the server, so they are not counted here. Their number is on the waiting screen.',
      permitNo: 'Permit',
      permitDate: 'Date',
      item: 'Item',
      chamber: 'Chamber',
      qty: 'Cartons',
      status: 'Status',
      permitRows: 'Permits under the number: {{count}}',
    },
  },
  settings: {
    account: {
      title: 'Your password',
      note: 'Change your own password here. It no longer sits on every screen.',
    },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arReportDoc)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enReportDoc)

/* 2026-12-12: a copy that could not start because PostgreSQL's own program is not
   on the service's PATH. The page says what to put in .env instead of printing
   "pg_dump was not found at pg_dump". */
const arBackupTool = {
  backups: {
    toolMissing: {
      title: 'النسخة ما اشتغلتش: pg_dump مش موجود على الجهاز',
      body: 'السيرفر دوّر على {{tool}} وما لاقاهوش. مش محتاج تغيّر PATH في ويندوز: قول للسيرفر مكانه في ملف .env.',
      stepOpen: 'افتح ملف .env في مجلد التطبيق.',
      stepAdd: 'زوّد السطر اللي تحت، وغيّر 17 لرقم النسخة اللي عندك.',
      stepRestart: 'اعمل restart للسيرفيس، وبعد كده اضغط «خُد نسخة» تاني.',
      example: 'مثال لو نسختك 17. لو عندك 16 أو 18 غيّر الرقم بس، وسيب باقي المسار زي ما هو.',
      tried: 'المكان اللي دوّر فيه',
    },
  },
}

const enBackupTool = {
  backups: {
    toolMissing: {
      title: 'The copy could not start: pg_dump is not on this machine',
      body: 'The server looked for {{tool}} and did not find it. You do not have to change the Windows PATH: tell the server where it is, in .env.',
      stepOpen: 'Open the .env file in the app folder.',
      stepAdd: 'Add the line below, and change 17 to the version you installed.',
      stepRestart: 'Restart the service, then press Take a copy again.',
      example: 'That example is for version 17. If yours is 16 or 18 change only that number.',
      tried: 'The place it looked',
    },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arBackupTool)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enBackupTool)

/* 2026-12-12: the logo. The page used to answer every refusal with the same
   sentence, so a 2 MB image and an SVG looked identical to him. These say which
   wall he hit, and name the cap and the formats. */
const arLogoWords = {
  settings: {
    company: {
      hint: 'الاسم والعنوان والتليفون ورقم السجل بيتطبعوا في ترويسة كل مستند. اللوجو PNG أو JPEG أو WebP، وأقصى حجم ٢ ميجا، وبيظهر في ترويسة البرنامج وعلى كل ورقة.',
      tooBigServer: 'السيرفر رفض الصورة: أكبر من ٢ ميجا. صغّرها وارفعها تاني.',
      wrongType: 'السيرفر رفض الصيغة: لازم تكون PNG أو JPEG أو WebP.',
      unreachable: 'الطلب ما وصلش للسيرفر خالص. اتأكد من الشبكة وإن السيرفر شغال، وبعدها جرّب تاني.',
      none: 'مفيش لوجو مرفوع، والبرنامج بيرسم العلامة الافتراضية.',
    },
  },
}

const enLogoWords = {
  settings: {
    company: {
      hint: 'The name, address, phone and register print in the header of every document. The logo is PNG, JPEG or WebP, at most 2 MB, and it shows in the app header and on every sheet.',
      tooBigServer: 'The server refused the image: it is over 2 MB. Shrink it and upload it again.',
      wrongType: 'The server refused the format: it must be PNG, JPEG or WebP.',
      unreachable: 'The request never reached the server. Check the network and that the server is running, then try again.',
      none: 'No logo uploaded; the app draws its own mark.',
    },
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arLogoWords)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enLogoWords)

const arErrorWords = {
  errors: {
    unknown: 'حصل خطأ غير متوقع ({{code}})، جرّب تاني.',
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
  },
}

const enErrorWords = {
  errors: {
    unknown: 'Something went wrong ({{code}}), try again.',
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
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arErrorWords)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enErrorWords)

/* ---------------------------------------------------------------------------
 * The redesign's words (2026-12): the home screen, the new navigation groups
 * and the new shell labels. Arabic first, simple everyday wording.
 * ------------------------------------------------------------------------ */
const arRedesign = {
  nav: { home: 'الرئيسية' },
  navGroup: { daily: 'العمل اليومي' },
  shell: {
    more: 'المزيد',
    userHead: 'حسابي',
  },
  home: {
    title: 'الرئيسية',
    hello: 'أهلاً {{name}}',
    workTitle: 'شغلك اليوم',
    workSub: 'سجّل صرف كراتين من العنبر بإذن على الورق.',
    newDispatch: 'صرف جديد',
    unsentOnline: '{{count}} صرف لم يصل بعد. اضغط للإرسال الآن.',
    unsentOffline: '{{count}} صرف في الانتظار. سيُرسل تلقائياً عند رجوع الشبكة.',
    allSent: 'كل ما سجّلته وصل.',
    attentionTitle: 'يحتاج انتباهك',
    attentionError: 'تعذر معرفة ما يحتاج انتباهك.',
    allClear: 'لا شيء يحتاج انتباهك الآن.',
    waiting: '{{count}} طلب تنتظر موافقتك (أقدمها {{hours}} ساعة)',
    negative: '{{item}}: الرصيد {{qty}} كرتون — أقل من صفر',
    expiring: '{{item}}: باقي {{days}} يوم على انتهاء الصلاحية',
    chambersTitle: 'عنابرك',
    numbersTitle: 'أرقام مهمة',
    numbersError: 'تعذر تحميل الأرقام.',
    numberStock: 'تنبيهات مفتوحة',
    numberTurnover: 'معدل الدوران',
    numberAvgAge: 'متوسط عمر المخزون (يوم)',
    numberDispatch: 'صرف في اليوم',
    wayin: 'تصفح المخزون والأصناف والدفعات.',
  },
}

const enRedesign = {
  nav: { home: 'Home' },
  navGroup: { daily: 'Daily work' },
  shell: {
    more: 'More',
    userHead: 'My account',
  },
  home: {
    title: 'Home',
    hello: 'Hello {{name}}',
    workTitle: 'Your work today',
    workSub: 'Record cartons leaving a chamber, with the paper permit number.',
    newDispatch: 'New dispatch',
    unsentOnline: '{{count}} dispatches have not arrived. Tap to send now.',
    unsentOffline: '{{count}} dispatches waiting. They send by themselves when the network returns.',
    allSent: 'Everything you recorded has arrived.',
    attentionTitle: 'Needs your attention',
    attentionError: 'Could not read what needs attention.',
    allClear: 'Nothing needs your attention right now.',
    waiting: '{{count}} requests waiting for your approval (oldest {{hours}} hours)',
    negative: '{{item}}: balance {{qty}} cartons — below zero',
    expiring: '{{item}}: {{days}} days left before expiry',
    chambersTitle: 'Your chambers',
    numbersTitle: 'Key numbers',
    numbersError: 'Could not load the numbers.',
    numberStock: 'Open alerts',
    numberTurnover: 'Turnover',
    numberAvgAge: 'Average stock age (days)',
    numberDispatch: 'Dispatches per day',
    wayin: 'Browse the stock, the items and the batches.',
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arRedesign)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enRedesign)

/* ---------------------------------------------------------------------------
 * Navigation over the History API (2026-12-18): what a screen the role may not
 * open says, and what an edited form asks before it is left.
 * ------------------------------------------------------------------------ */
const arRouting = {
  nav: {
    forbiddenTitle: 'الشاشة دي مش متاحة لحسابك',
    forbiddenBody: 'دور حسابك مش بيفتح الشاشة دي. ارجع للرئيسية، أو كلّم المدير لو محتاجها.',
    unsaved: 'فيه تغييرات لسه ما اتحفظتش. تسيب الشاشة؟',
    leaveApp: 'تخرج من النظام؟',
  },
}

const enRouting = {
  nav: {
    forbiddenTitle: 'This screen is not open to your account',
    forbiddenBody: 'Your role does not open this screen. Go back to Home, or ask the admin if you need it.',
    unsaved: 'There are unsaved changes. Leave this screen?',
    leaveApp: 'Leave the app?',
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arRouting)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enRouting)

/* ---------------------------------------------------------------------------
 * The component library's gallery (2026-12-18): a hidden page that shows every
 * shared component and its states, used by the visual suite.
 * ------------------------------------------------------------------------ */
const arGallery = {
  nav: { gallery: 'معرض المكوّنات' },
  import: { deleteLabel: 'حذف العملية' },
  gallery: {
    title: 'معرض المكوّنات',
    sub: 'كل مكوّن في المكتبة، وكل حالة منه. صفحة مخفية للفحص البصري.',
    buttons: 'الأزرار',
    primary: 'إجراء أساسي',
    secondary: 'إجراء ثانوي',
    danger: 'إجراء خطر',
    ghost: 'إجراء خفيف',
    small: 'صغير',
    loading: 'جارٍ',
    withIcon: 'بأيقونة',
    iconButton: 'زر أيقونة',
    fields: 'الحقول',
    section: 'قسم من نموذج',
    sectionHint: 'عنوان القسم وشرحه، ثم الحقول تحته.',
    name: 'اسم الصنف',
    nameHint: 'الاسم كما يظهر في الأذون.',
    nameError: 'اكتب الاسم.',
    quantity: 'الكمية',
    quantityHint: 'الأرقام العربية مقبولة: ٢٥٫٥ تصبح 25.5',
    category: 'التصنيف',
    cat1: 'دواجن',
    cat2: 'لحوم',
    note: 'ملاحظة',
    active: 'مفعّل',
    segment: 'شريط الاختيار',
    tabs: 'التبويبات',
    one: 'الأول',
    two: 'الثاني',
    badges: 'الشارات',
    ok: 'سليم',
    warn: 'قريب الانتهاء',
    bad: 'سالب',
    neutral: 'عادي',
    table: 'الجدول',
    code: 'الكود',
    nameCol: 'الصنف',
    qtyCol: 'الكراتين',
    states: 'الحالات',
    empty: 'لا شيء هنا',
    emptyBody: 'الحالة الفارغة تقول ما العمل بعدها.',
    error: 'تعذر التحميل',
    errorBody: 'الحالة الخطأ تحمل زر إعادة المحاولة.',
    dialogs: 'النوافذ',
    openDialog: 'افتح نافذة',
    openConfirm: 'افتح تأكيداً',
    dialogTitle: 'نافذة تجريبية',
    dialogBody: 'النافذة تحبس التركيز، وتُغلق بمفتاح Esc، وتُرجع التركيز إلى الزر الذي فتحها.',
    confirmTitle: 'تأكيد تجريبي',
    confirmBody: 'هل تريد المتابعة؟',
    confirm: 'متابعة',
    confirmed: 'تم التأكيد.',
    toasts: 'التنبيهات',
    toastOk: 'تنبيه ناجح',
    toastBad: 'تنبيه فاشل',
    toastUndo: 'تنبيه بتراجع',
    toastMessage: 'تم الحفظ.',
    toastBadMessage: 'تعذر الحفظ.',
    toastUndoMessage: 'تم الحذف.',
    undone: 'تم التراجع.',
    undo: 'تراجع',
  },
}

const enGallery = {
  nav: { gallery: 'Component gallery' },
  import: { deleteLabel: 'Delete attempt' },
  gallery: {
    title: 'Component gallery',
    sub: 'Every component in the library, and every state of it. A hidden page for the visual check.',
    buttons: 'Buttons',
    primary: 'Primary action',
    secondary: 'Secondary action',
    danger: 'Danger action',
    ghost: 'Quiet action',
    small: 'Small',
    loading: 'Working',
    withIcon: 'With icon',
    iconButton: 'Icon button',
    fields: 'Fields',
    section: 'A section of a form',
    sectionHint: 'The section title and its hint, then the fields under them.',
    name: 'Item name',
    nameHint: 'The name as it appears on the permits.',
    nameError: 'Write the name.',
    quantity: 'Quantity',
    quantityHint: 'Arabic digits are accepted: ٢٥٫٥ becomes 25.5',
    category: 'Category',
    cat1: 'Poultry',
    cat2: 'Meat',
    note: 'Note',
    active: 'Active',
    segment: 'Segment control',
    tabs: 'Tabs',
    one: 'First',
    two: 'Second',
    badges: 'Badges',
    ok: 'Fine',
    warn: 'Expiring soon',
    bad: 'Negative',
    neutral: 'Plain',
    table: 'Table',
    code: 'Code',
    nameCol: 'Item',
    qtyCol: 'Cartons',
    states: 'States',
    empty: 'Nothing here',
    emptyBody: 'The empty state says what to do next.',
    error: 'Could not load',
    errorBody: 'The error state carries a retry button.',
    dialogs: 'Dialogs',
    openDialog: 'Open a dialog',
    openConfirm: 'Open a confirm',
    dialogTitle: 'A dialog',
    dialogBody: 'The dialog traps the focus, closes on Esc, and gives the focus back to the button that opened it.',
    confirmTitle: 'A confirmation',
    confirmBody: 'Do you want to continue?',
    confirm: 'Continue',
    confirmed: 'Confirmed.',
    toasts: 'Toasts',
    toastOk: 'Success toast',
    toastBad: 'Failure toast',
    toastUndo: 'Toast with undo',
    toastMessage: 'Saved.',
    toastBadMessage: 'Could not save.',
    toastUndoMessage: 'Deleted.',
    undone: 'Undone.',
    undo: 'Undo',
  },
}

mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, arGallery)
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, enGallery)

/* The card list on a phone: what the Details toggle says. */
mergeDeep(resources.ar.translation as unknown as Record<string, unknown>, { common: { details: 'التفاصيل' } })
mergeDeep(resources.en.translation as unknown as Record<string, unknown>, { common: { details: 'Details' } })
