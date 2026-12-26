/**
 * Arabic strings for errors: errors, err.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
import { AR_ERRORS } from '../../error-messages/sentences'

export const arErrors: Record<string, unknown> = {
  // The sentences live in web/src/error-messages/sentences.ts, which is
  // where describeError reads them from. This file spreads that one table
  // instead of holding a second copy: the two used to drift, and a screen
  // using t('errors.X') said something different from the banner above it.
  "errors": AR_ERRORS,

  "err": {
    "WAREHOUSE_NOT_ASSIGNED": "هذا العنبر غير مسند إليك. اطلب من المدير إسناده لك أولًا.",
    "FORBIDDEN": "هذا الإجراء ليس لدورك.",
    "generic": "لم يقبل الخادم هذا الطلب. أعد المحاولة، وأبلغ المدير إن تكرر.",
    "VALIDATION_FAILED": "بيانات الصرف غير مكتملة أو غير مقبولة. راجع الصنف والكمية ورقم الإذن.",
    "PERMIT_DUPLICATE": "رقم الإذن هذا مسجل بالفعل في نفس السنة. راجع الرقم في الورقة.",
    "BATCH_EXPIRED": "هذه الدفعة منتهية الصلاحية، ولا يمكن صرفها.",
    "NOT_FOUND": "الصنف أو الدفعة لم تعد موجودة في السجل.",
    "DB_UNAVAILABLE": "قاعدة البيانات غير متاحة الآن. الصرف محفوظ على الجهاز وسيُرسل تلقائياً.",
    "RETRY_LATER": "الخادم مشغول. الصرف محفوظ على الجهاز وسيُرسل عند إعادة المحاولة.",
    "RATE_LIMITED": "طلبات كثيرة في وقت قصير. انتظر قليلاً ثم أعد الإرسال."
  }
}
