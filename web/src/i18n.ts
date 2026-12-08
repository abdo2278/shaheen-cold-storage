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
      app: { name: 'مخزن شاهين', subtitle: 'صرف من العنابر' },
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
        cartons: 'الكمية بالكراتين',
        decimal: 'أو اكتب الكمية',
        half: 'نصف',
        over: 'أكثر من الرصيد المتاح',
        permit: 'رقم الإذن',
        permitHint: 'اكتب رقم الإذن من الورقة',
        destination: 'الوجهة',
        receiver: 'المستلم',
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
        retry: 'إعادة المحاولة',
      },
      conflict: {
        title: 'الكمية تغيّرت',
        body: 'الكمية المطلوبة لم تعد مطابقة لما في المخزن. راجع الفرق ثم اختر.',
        requested: 'المطلوب',
        current: 'الحالي في المخزن',
        reason: 'السبب',
        refresh: 'تحديث الكمية',
        reduce: 'إنقاص إلى المتاح',
        cancel: 'إلغاء الطلب',
        reasons: { BATCH_CHANGED: 'تغيّر رصيد الدفعة', INSUFFICIENT_STOCK: 'الرصيد لا يكفي', BATCH_EXPIRED: 'الدفعة منتهية' },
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
      app: { name: 'Shaheen Cold Storage', subtitle: 'Chamber dispatch' },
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
        cartons: 'Cartons',
        decimal: 'Or type the quantity',
        half: 'Half',
        over: 'More than the balance',
        permit: 'Permit number',
        permitHint: 'Type the number printed on the paper',
        destination: 'Destination',
        receiver: 'Receiver',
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
        retry: 'Try again',
      },
      conflict: {
        title: 'Quantity changed',
        body: 'The requested quantity no longer matches the stock. Check the difference, then choose.',
        requested: 'Requested',
        current: 'In stock',
        reason: 'Reason',
        refresh: 'Refresh quantity',
        reduce: 'Reduce to available',
        cancel: 'Cancel request',
        reasons: { BATCH_CHANGED: 'Batch balance changed', INSUFFICIENT_STOCK: 'Not enough stock', BATCH_EXPIRED: 'Batch expired' },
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
  bandValue: { green: 'أخضر', yellow: 'أصفر', orange: 'برتقالي', red: 'أحمر' },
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
      chamber: 'عنبر',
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
      chamber: 'عنبر',
      count: 'العدد',
      oldest: 'الأقدم (ساعة)',
      permitGaps: 'أرقام الإذن الناقصة',
      chamberId: 'رقم العنبر',
      year: 'السنة',
      check: 'فحص',
      gapResult: 'من {{start}} إلى {{end}} · مستخدم {{used}} · ناقص {{missing}}',
      expiry: 'الصلاحية',
      reconciliation: 'المطابقة اليومية',
      reconciliationNote: 'أرقام النظام لهذا اليوم، تُقارن بورقة الإكسل.',
      line: 'البند',
      cartons: 'كراتين',
      opening: 'الرصيد الافتتاحي',
      inflow: 'وارد',
      outflow: 'صادر',
      adjustment: 'تسوية',
      reversal: 'عكس',
      closing: 'الرصيد الختامي',
      produced: 'الإنتاج',
      expires: 'الانتهاء',
      daysLeft: 'الأيام المتبقية',
      band: 'النطاق',
    },
    audit: { title: 'سجل التدقيق', from: 'من', to: 'إلى', refresh: 'تحديث', count: '{{count}} سطر', when: 'الوقت', who: 'من', action: 'الإجراء', entity: 'السجل' },
    approvals: { summary: '{{count}} في الانتظار، أقدمها {{hours}} ساعة', waiting: 'منتظر {{hours}} ساعة' },
  },
  viewer: {
    title: 'نظرة عامة',
    cartons: 'كراتين في المخزن',
    batches: 'دفعات',
    expired: 'منتهية',
    perDay: 'صرف في اليوم',
    stock: 'المخزون',
    chamber: 'عنبر',
    item: 'الصنف',
    band: 'النطاق',
    batches2: 'الدفعات',
  },
}

const enPhase4 = {
  nav: { queue: 'Queue', reports: 'Reports', audit: 'Audit', viewer: 'Overview' },
  bandValue: { green: 'Green', yellow: 'Yellow', orange: 'Orange', red: 'Red' },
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
      chamberId: 'Chamber id',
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
      adjustment: 'Adjustment',
      reversal: 'Reversal',
      closing: 'Closing',
      produced: 'Produced',
      expires: 'Expires',
      daysLeft: 'Days left',
      band: 'Band',
    },
    audit: { title: 'Audit log', from: 'From', to: 'To', refresh: 'Refresh', count: '{{count}} rows', when: 'When', who: 'Who', action: 'Action', entity: 'Entity' },
    approvals: { summary: '{{count}} waiting, oldest {{hours}}h', waiting: 'waiting {{hours}}h' },
  },
  viewer: {
    title: 'Overview',
    cartons: 'Cartons in stock',
    batches: 'Batches',
    expired: 'Expired',
    perDay: 'Dispatches per day',
    stock: 'Stock',
    chamber: 'Chamber',
    item: 'Item',
    band: 'Band',
    batches2: 'Batches',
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
