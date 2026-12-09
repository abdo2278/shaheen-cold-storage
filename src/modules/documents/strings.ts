/**
 * Every Arabic word that appears on a printed document, in one place (plan
 * section 4.11 and the Phase 5 note that the owner approves the printed output).
 *
 * The owner reads this file, not the templates. If a label is wrong, it is wrong
 * here and only here. The English column beside each string is for the developer
 * and the reviewer, and is never printed.
 */
export const DOCUMENT_STRINGS = {
  common: {
    systemName: 'مخزن شاهين',
    printedFrom: 'نسخة مطبوعة من سجل النظام',
    date: 'التاريخ',
    chamber: 'العنبر',
    item: 'الصنف',
    cartons: 'الكراتين',
    batches: 'الدفعات',
    band: 'النطاق',
    total: 'الإجمالي',
    generatedAt: 'وقت الطباعة',
    templateVersion: 'إصدار القالب',
    page: 'صفحة',
  },
  bands: { red: 'أحمر', orange: 'برتقالي', yellow: 'أصفر', green: 'أخضر' },
  daily: {
    title: 'التقرير الإداري اليومي',
    subtitle: 'حركة المخزون ليوم واحد، مطابقة لورقة الإكسل',
    opening: 'الرصيد الافتتاحي',
    inflow: 'وارد',
    outflow: 'صادر',
    adjustmentIn: 'تسوية وارد',
    adjustmentOut: 'تسوية صادر',
    reversal: 'عكس',
    closing: 'الرصيد الختامي',
    pending: 'طلبات في انتظار الموافقة',
    oldest: 'أقدمها (ساعة)',
    expired: 'كراتين منتهية الصلاحية',
    signature: 'توقيع المسؤول',
  },
  stock: {
    title: 'تقرير المخزون',
    subtitle: 'الكميات الموجودة في كل عنبر لكل صنف',
    asOf: 'كما في نهاية يوم',
  },
  expiry: {
    title: 'تقرير الصلاحية',
    subtitle: 'الدفعات القريبة من الانتهاء والمنتهية',
    produced: 'الإنتاج',
    expires: 'الانتهاء',
    daysLeft: 'الأيام المتبقية',
    qty: 'الكمية',
  },
  dispatchNote: {
    title: 'إذن تسليم',
    subtitle: 'نسخة من سجل الحركة، توقّع عند التسليم',
    movementNo: 'رقم الحركة',
    permitNo: 'رقم الإذن',
    productionDate: 'تاريخ الإنتاج',
    expiryDate: 'تاريخ الانتهاء',
    qty: 'عدد الكراتين',
    destination: 'الوجهة',
    receiver: 'المستلم',
    storekeeper: 'أمين المخزن',
    recordedAt: 'وقت التسجيل',
    storekeeperSign: 'توقيع أمين المخزن',
    receiverSign: 'توقيع المستلم',
  },
} as const

/**
 * The version of each document's layout and wording. A printed page carries it,
 * so a document on paper can always be traced to the template that made it, and
 * a change to a label is a version bump rather than a silent difference.
 */
export const TEMPLATE_VERSIONS = {
  daily: 'daily-report/1',
  stock: 'stock-report/1',
  expiry: 'expiry-report/1',
  dispatchNote: 'dispatch-note/1',
  permit: 'permit/1',
} as const

export type DocumentKind = keyof typeof TEMPLATE_VERSIONS
