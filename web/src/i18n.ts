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
      app: { name: 'مخزن شاهر', subtitle: 'الشحن إلى الغرف' },
      nav: { dispatch: 'صرف', outbox: 'قائمة الانتظار', approvals: 'الموافقات' },
      outbox: {
        sendAll: 'إرسال الآن',
        status: { queued: 'في الانتظار', syncing: 'يُرسل', failed: 'فشل', conflict: 'يحتاج قراراً', done: 'تم' },
      },
      status: { online: 'متصل', offline: 'بدون شبكة', queued: '{{count}} في الانتظار' },
      dispatch: {
        title: 'صرف كراتين',
        chamber: 'الغرفة',
        batch: 'رقم الدفعة',
        item: 'الصنف',
        available: 'المتاح',
        cartons: 'عدد الكراتين',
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
        empty: 'لا توجد طلبات',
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
