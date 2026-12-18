/**
 * Arabic strings for bell: bell.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const arBell: Record<string, unknown> = {
  "bell": {
    "title": "التنبيهات",
    "empty": "لا شيء يحتاج انتباهك الآن",
    "dismiss": "إخفاء",
    "total": "{{count}} تنبيه",
    "source": {
      "negative_balance": "رصيد بالسالب",
      "at_or_below_minimum": "عند الحد الأدنى",
      "zero_in_chamber": "صفر في العنبر",
      "expiring": "قريب الانتهاء",
      "expiring_summary": "قبل الانتهاء بشهر",
      "expired": "منتهي الصلاحية",
      "permit_pending": "إذن بانتظار الاعتماد",
      "permit_rejected": "إذن مرفوض",
      "account_locked": "حساب مقفل",
      "import_rejected": "استيراد فيه سطور مرفوضة",
      "reconciliation_difference": "اختلاف بين الملف والسجل",
      "opening_missing": "عنبر بدون جرد افتتاحي"
    },
    "detail": {
      "negative": "{{item}} في {{chamber}}: {{qty}} كرتونة",
      "minimum": "{{item}} في {{chamber}}: {{qty}} من {{min}}",
      "zero": "{{item}} في {{chamber}}: لا شيء متبقٍ",
      "expiring": "{{item}} في {{chamber}}: {{qty}} كرتونة، تنتهي بعد {{days}} يوم",
      "expired": "{{item}} في {{chamber}}: {{qty}} كرتونة، انتهت قبل {{days}} يوم",
      "expiringSummary_zero": "لا دفعات تنتهي خلال {{days}} يومًا",
      "expiringSummary_one": "دفعة واحدة تنتهي خلال {{days}} يومًا: {{cartons}} كرتونة",
      "expiringSummary_two": "دفعتان تنتهيان خلال {{days}} يومًا: {{cartons}} كرتونة",
      "expiringSummary_few": "{{count}} دفعات تنتهي خلال {{days}} يومًا: {{cartons}} كرتونة",
      "expiringSummary_many": "{{count}} دفعة تنتهي خلال {{days}} يومًا: {{cartons}} كرتونة",
      "expiringSummary_other": "{{count}} دفعة تنتهي خلال {{days}} يومًا: {{cartons}} كرتونة",
      "permitPending": "إذن {{no}} ينتظر منذ {{days}} يوم · {{lines}} سطر",
      "permitRejected": "إذن {{no}}: {{reason}}",
      "accountLocked": "{{username}} مقفل حتى {{until}} بعد {{count}} محاولات خاطئة",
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
}
