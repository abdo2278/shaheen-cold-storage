/**
 * Every Arabic word that appears on a printed document, in one place (plan
 * section 4.11 and the Phase 5 note that the owner approves the printed output).
 *
 * The owner reads this file, not the templates. If a label is wrong, it is wrong
 * here and only here. The English column beside each string is for the developer
 * and the reviewer, and is never printed.
 */
import { PAPER_WORDS } from '../../lib/paper.js'

export const DOCUMENT_STRINGS = {
  common: {
    /* The furniture the page draws itself (the header band, the footer band and
       the page number) says these words in lib/paper.ts, so they are owned
       there and read here: the wording endpoint and the paper cannot disagree. */
    systemName: PAPER_WORDS.systemName,
    printedFrom: PAPER_WORDS.printedFrom,
    date: 'التاريخ',
    chamber: 'العنبر',
    item: 'الصنف',
    cartons: 'الكراتين',
    batches: 'الدفعات',
    band: 'النطاق',
    total: 'الإجمالي',
    generatedAt: PAPER_WORDS.printedAt,
    templateVersion: PAPER_WORDS.templateVersion,
    page: PAPER_WORDS.page,
    of: PAPER_WORDS.pageOf,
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
  daily: 'daily-report/2',
  stock: 'stock-report/2',
  expiry: 'expiry-report/2',
  dispatchNote: 'dispatch-note/2',
  permit: 'permit/2',
} as const

export type DocumentKind = keyof typeof TEMPLATE_VERSIONS
