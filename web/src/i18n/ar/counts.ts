/**
 * Arabic strings for counts: counts.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const arCounts: Record<string, unknown> = {
  "counts": {
    "opened": "A new count is open",
    "closed": "The count is closed",
    "title": "الجرد الفعلي",
    "sub": "عدّ ما في العنبر، والنظام يحسب الفرق ويحوّله تسوية بسبب واضح.",
    "filter": "الحالة",
    "allStatuses": "كل الحالات",
    "list": "الجردات",
    "empty": "لا جردات بعد. افتح جرداً جديداً من الأعلى.",
    "pagerState": "صفحة {{page}} من {{pages}} · {{total}} جرد",
    "status": {
      "draft": "مفتوح",
      "closed": "مغلق"
    },
    "col": {
      "chamber": "العنبر",
      "opened": "تاريخ الفتح",
      "by": "فتحه",
      "lines": "الأصناف",
      "counted": "عُدّ منها",
      "differences": "فروق",
      "status": "الحالة",
      "item": "الصنف",
      "expiry": "الصلاحية",
      "book": "الدفتري",
      "countedQty": "المعدود",
      "diff": "الفرق"
    },
    "new": {
      "title": "جرد جديد",
      "chamber": "العنبر",
      "pick": "اختر العنبر",
      "note": "ملاحظة (اختياري)",
      "open": "افتح الجرد",
      "hint": "الفتح ينسخ الرصيد الدفتري لكل صنف في العنبر. جرد واحد مفتوح لكل عنبر."
    },
    "detail": {
      "title": "جرد {{chamber}}",
      "sub": "{{status}} · فُتح {{opened}} بواسطة {{by}}",
      "back": "رجوع",
      "lines": "أصناف الجرد",
      "refresh": "حدّث الأصناف",
      "net": "صافي الفرق",
      "stale": "الرصيد الدفتري اتحرك في {{count}} صنف بعد الفتح. اضغط \"حدّث الأصناف\" قبل الإغلاق.",
      "moved": "الرصيد اتحرك",
      "close": "إغلاق الجرد",
      "cancel": "إلغاء الجرد",
      "notSaved": "الكمية لم تُحفظ: {{item}}",
      "badQty": "الكمية غير صحيحة: {{item}}",
      "closeStopped": "لم يُغلق الجرد: {{count}} سطر لم يُحفظ. صحّح السطور المعلَّمة ثم أعد المحاولة.",
      "closedLine": "أُغلق بواسطة {{by}} في {{at}}."
    },
    "close": {
      "title": "إغلاق الجرد",
      "body": "سيتم تحويل {{differences}} فرق إلى حركات تسوية بسبب \"جرد فعلي\"، ويصبح الرصيد الدفتري مطابقاً للمعدود. صافي الفرق {{net}}. لا يمكن التراجع بعد الإغلاق.",
      "note": "سبب أو ملاحظة تُكتب على الحركات (اختياري)",
      "confirm": "أغلق وسوِّ الفروق"
    },
    "cancel": {
      "title": "إلغاء الجرد",
      "body": "سيُحذف هذا الجرد المفتوح ولا يبقى منه أثر في الأرصدة. الأصناف التي عُدّت تُفقد.",
      "confirm": "احذف الجرد"
    },
    "sheet": {
      "title": "ورقة جرد",
      "blankTitle": "ورقة جرد على الورق",
      "blankHint": "اطبع ورقة فاضية للعنبر من غير ما تفتح جرد. السطور هي نفسها اللي هتظهر في الجرد لما تفتحه.",
      "openBlank": "اطبع ورقة فاضية",
      "printSheet": "اطبع الورقة",
      "print": "طباعة",
      "back": "رجوع",
      "chamber": "العنبر",
      "count": "الجرد",
      "noCount": "بدون جرد مفتوح",
      "date": "التاريخ",
      "lines": "السطور",
      "lineNo": "#",
      "itemCode": "كود الصنف",
      "item": "الصنف",
      "production": "الإنتاج",
      "expiry": "الانتهاء",
      "qty": "العدد",
      "note": "ملاحظة",
      "countedBy": "اسم من عدّ",
      "signature": "التوقيع",
      "printedFrom": "نسخة مطبوعة من سجل النظام",
      "foot": "اكتب العدد بالكراتين في خانة العدد. الورقة من غير أرصدة الدفتر عمدًا، عشان العدّ يطلع من العنبر مش من الشاشة."
    }
  }
}
